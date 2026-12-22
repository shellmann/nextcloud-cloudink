<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

use OCP\Http\Client\IClientService;
use OCP\ICache;
use OCP\ICacheFactory;
use Psr\Log\LoggerInterface;

/**
 * The name of the village or city district at a position, from OpenStreetMap
 * (Nominatim). Asked by the server, only for who switched the map on, with
 * coordinates rounded to about a hundred metres (coarser ones often land in the
 * next district) and nothing about the user. Answers are kept, as the usage
 * policy of the service asks.
 */
class PlaceNameService {
	private const URL = 'https://nominatim.openstreetmap.org/reverse';
	private const KEPT_SECONDS = 30 * 24 * 3600;
	/** District or village, no street */
	private const ZOOM = 14;

	private ICache $cache;

	public function __construct(
		private IClientService $clientService,
		ICacheFactory $cacheFactory,
		private LoggerInterface $logger,
	) {
		$this->cache = $cacheFactory->createDistributed('cloudink-placename');
	}

	/** @return ?string null when there is none or it cannot be asked */
	public function of(float $lat, float $lon, string $language): ?string {
		$lat = number_format($lat, 3, '.', '');
		$lon = number_format($lon, 3, '.', '');
		$key = "$lat,$lon,$language";
		$kept = $this->cache->get($key);
		if (is_string($kept)) {
			return $kept === '' ? null : $kept;
		}
		try {
			$response = $this->clientService->newClient()->get(self::URL, [
				'query' => [
					'format' => 'jsonv2',
					'lat' => $lat,
					'lon' => $lon,
					'zoom' => self::ZOOM,
					'accept-language' => $language,
				],
				// The service wants to know which program asks
				'headers' => ['User-Agent' => 'Cloudink (Nextcloud app)'],
				'timeout' => 6,
			]);
			$name = self::read((string)$response->getBody());
		} catch (\Exception $e) {
			$this->logger->info('Cloudink: no name for the place', ['exception' => $e]);
			return null;
		}
		$this->cache->set($key, $name ?? '', self::KEPT_SECONDS);
		return $name;
	}

	/**
	 * "Smallby" for a village that belongs to a municipality, "Camden, London"
	 * for a district of a town, whose name alone may mean little; the town when
	 * there is nothing smaller.
	 */
	public static function read(string $body): ?string {
		$address = json_decode($body, true)['address'] ?? [];
		$first = static function (array $kinds) use ($address): ?string {
			foreach ($kinds as $kind) {
				$name = $address[$kind] ?? null;
				if (is_string($name) && $name !== '') {
					return $name;
				}
			}
			return null;
		};
		$village = $first(['village', 'hamlet']);
		$town = $first(['city', 'town', 'municipality', 'county']);
		$district = $first(['suburb', 'quarter', 'city_district']);
		$name = $village
			?? ($district !== null && $town !== null && $district !== $town ? "$district, $town" : $town ?? $district);
		return $name === null ? null : mb_substr($name, 0, EntryService::MAX_PLACE_LENGTH);
	}
}
