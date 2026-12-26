<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

use OCP\Http\Client\IClientService;
use OCP\ICache;
use OCP\ICacheFactory;
use Psr\Log\LoggerInterface;

/**
 * The name of the village or city district at a position, and the position of a
 * village or town with a given name, both from OpenStreetMap (Nominatim). Asked
 * by the server, only for who switched the map on. Positions are rounded to
 * about a hundred metres (coarser ones often land in the next district), and
 * nothing about the user is sent. Answers are kept, as the usage policy of the
 * service asks.
 */
class PlaceNameService {
	private const URL = 'https://nominatim.openstreetmap.org/reverse';
	private const SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
	private const KEPT_SECONDS = 30 * 24 * 3600;
	/**
	 * The finest level: only there the answer tells which town or village the
	 * position is in. Coarser levels name the nearest village, even from inside
	 * a town. No street is taken from the answer.
	 */
	private const ZOOM = 18;
	/** A place of the wanted name this close counts before better known ones */
	private const NEAR_KM = 30;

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
		$key = self::ZOOM . ":$lat,$lon,$language";
		$kept = $this->cache->get($key);
		if (is_string($kept)) {
			return $kept === '' ? null : $kept;
		}
		$body = $this->ask(self::URL, [
			'lat' => $lat,
			'lon' => $lon,
			'zoom' => self::ZOOM,
			'accept-language' => $language,
		]);
		if ($body === null) {
			return null;
		}
		$name = self::read($body);
		$this->cache->set($key, $name ?? '', self::KEPT_SECONDS);
		return $name;
	}

	/**
	 * Where the village or town of this name is. Only places called exactly so
	 * count: a name of the user's own, like "Grandma's garden", leads nowhere.
	 *
	 * @param ?array{0: float, 1: float} $near position the place is expected close to
	 * @param ?array{0: float, 1: float} $around region to prefer in the search
	 * @return ?array{lat: float, lon: float} null when there is none or it cannot be asked
	 */
	public function find(string $name, ?array $near, ?array $around, string $language): ?array {
		$query = [
			'q' => $name,
			'featureType' => 'settlement',
			'limit' => 10,
			'namedetails' => 1,
			'accept-language' => $language,
		];
		if ($around !== null) {
			// About a hundred kilometres each way; only a preference, not a limit
			[$lat, $lon] = [round($around[0], 1), round($around[1], 1)];
			$query['viewbox'] = implode(',', [$lon - 1, min($lat + 1, 90), $lon + 1, max($lat - 1, -90)]);
		}
		$key = 'find:' . hash('sha256', json_encode($query));
		$body = $this->cache->get($key);
		if (!is_string($body)) {
			$body = $this->ask(self::SEARCH_URL, $query);
			if ($body === null) {
				return null;
			}
			$this->cache->set($key, $body, self::KEPT_SECONDS);
		}
		return self::pick($body, $name, $near);
	}

	/** @return ?string the body of the answer, null when there is none */
	private function ask(string $url, array $query): ?string {
		try {
			$response = $this->clientService->newClient()->get($url, [
				'query' => ['format' => 'jsonv2'] + $query,
				// The service wants to know which program asks
				'headers' => ['User-Agent' => 'Cloudink (Nextcloud app)'],
				'timeout' => 6,
			]);
			return (string)$response->getBody();
		} catch (\Exception $e) {
			$this->logger->info('Cloudink: the place service did not answer', ['exception' => $e]);
			return null;
		}
	}

	/**
	 * The match of a search: the closest one to $near within reach, else the
	 * first, which the service holds to be the best known.
	 *
	 * @param ?array{0: float, 1: float} $near
	 * @return ?array{lat: float, lon: float}
	 */
	public static function pick(string $body, string $name, ?array $near): ?array {
		// "Smallby, Greatby" is called Smallby, "Newton (East)" Newton
		$plain = static fn (string $s): string => mb_strtolower(trim((string)preg_replace('/\s*\([^)]*\)/', '', explode(',', $s)[0])));
		$wanted = $plain($name);
		$results = json_decode($body, true);
		$first = null;
		$closest = null;
		$distance = (float)self::NEAR_KM;
		foreach (is_array($results) ? $results : [] as $result) {
			$names = [$result['name'] ?? '', ...array_values($result['namedetails'] ?? [])];
			$called = array_filter($names, static fn ($n) => is_string($n) && $plain($n) === $wanted);
			if ($wanted === '' || $called === [] || !is_numeric($result['lat'] ?? null) || !is_numeric($result['lon'] ?? null)) {
				continue;
			}
			$found = ['lat' => round((float)$result['lat'], 5), 'lon' => round((float)$result['lon'], 5)];
			$first ??= $found;
			if ($near !== null) {
				// Flat is close enough over these distances
				$km = 111.2 * hypot($found['lat'] - $near[0], ($found['lon'] - $near[1]) * cos(deg2rad($near[0])));
				if ($km <= $distance) {
					[$closest, $distance] = [$found, $km];
				}
			}
		}
		return $closest ?? $first;
	}

	/**
	 * "Smallby, Greatby" for a village that belongs to a town or municipality
	 * and "Camden, London" for a district of a town, as their names alone may
	 * mean little or something else; the town when there is nothing smaller.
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
		$town = $first(['city', 'town', 'municipality']);
		$part = $village ?? $first(['suburb', 'quarter', 'city_district']);
		$name = $part !== null && $town !== null && $part !== $town
			? "$part, $town"
			: $town ?? $part ?? $first(['county']);
		return $name === null ? null : mb_substr($name, 0, EntryService::MAX_PLACE_LENGTH);
	}
}
