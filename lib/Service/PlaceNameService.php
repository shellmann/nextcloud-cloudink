<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

use OCP\Http\Client\IClientService;
use OCP\ICache;
use OCP\ICacheFactory;
use Psr\Log\LoggerInterface;

/**
 * The name of the village or city district at a position, and the villages and
 * towns a typed name may mean, both from OpenStreetMap (Nominatim), or the service the administrator named. Asked
 * by the server, only for who switched the map on. Positions are rounded to
 * about a hundred metres (coarser ones often land in the next district), and
 * nothing about the user is sent. Answers are kept, as the usage policy of the
 * service asks.
 */
class PlaceNameService {
	private const KEPT_SECONDS = 30 * 24 * 3600;
	/**
	 * The finest level: only there the answer tells which town or village the
	 * position is in. Coarser levels name the nearest village, even from inside
	 * a town. No street is taken from the answer.
	 */
	private const ZOOM = 18;
	/** Places this close are offered before better known ones */
	private const NEAR_KM = 30;
	/** Two results of the same name this close are the same place */
	private const SAME_KM = 10;
	private const OFFERED = 3;

	private ICache $cache;

	public function __construct(
		private IClientService $clientService,
		ICacheFactory $cacheFactory,
		private LoggerInterface $logger,
		private ServiceAddresses $addresses,
	) {
		$this->cache = $cacheFactory->createDistributed('cloudink-placename');
	}

	/** @return ?string null when there is none or it cannot be asked */
	public function of(float $lat, float $lon, string $language): ?string {
		$lat = number_format($lat, 3, '.', '');
		$lon = number_format($lon, 3, '.', '');
		$base = $this->addresses->search();
		if ($base === null) {
			return null;
		}
		$url = $base . '/reverse';
		$key = hash('sha256', $url) . ':' . self::ZOOM . ":$lat,$lon,$language";
		$kept = $this->cache->get($key);
		if (is_string($kept)) {
			return $kept === '' ? null : $kept;
		}
		$body = $this->ask($url, [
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
	 * Villages and towns a typed name may mean, for the user to choose from.
	 *
	 * Only the name is sent: preferring a region would leave out namesakes abroad.
	 *
	 * @param ?array{0: float, 1: float} $near position to list close places first
	 * @return ?list<array{lat: float, lon: float, name: string, detail: string}> null when the service cannot be asked
	 */
	public function search(string $name, ?array $near, string $language): ?array {
		$query = [
			'q' => $name,
			'featureType' => 'settlement',
			// Enough that the one nearby is among them, also for a common name
			'limit' => 40,
			'addressdetails' => 1,
			'accept-language' => $language,
		];
		$base = $this->addresses->search();
		if ($base === null) {
			return null;
		}
		$url = $base . '/search';
		$key = 'search:' . hash('sha256', $url . json_encode($query));
		$body = $this->cache->get($key);
		if (!is_string($body)) {
			$body = $this->ask($url, $query);
			if ($body === null || !self::isResultList($body)) {
				return null;
			}
			$this->cache->set($key, $body, self::KEPT_SECONDS);
		}
		return self::matches($body, $near);
	}

	/** A list of hits, also an empty one; an error page or message is none */
	public static function isResultList(string $body): bool {
		$results = json_decode($body, true);
		return is_array($results) && array_is_list($results);
	}

	/** @return ?string the body of the answer, null when there is none */
	private function ask(string $url, array $query): ?string {
		try {
			$response = $this->clientService->newClient()->get($url, [
				'query' => ['format' => 'jsonv2'] + $query,
				// The service wants to know which program asks
				'headers' => ['User-Agent' => 'Cloudink (Nextcloud app; https://github.com/shellmann/nextcloud-cloudink)'],
				'timeout' => 6,
				// A redirect could lead away from https, with the position in its address
				'allow_redirects' => false,
			]);
			if ($response->getStatusCode() !== 200) {
				$this->logger->info('Cloudink: the place service did not answer', ['status' => $response->getStatusCode()]);
				return null;
			}
			return (string)$response->getBody();
		} catch (\Exception $e) {
			// Not the exception itself: its message holds the address with the position or the name
			$this->logger->info('Cloudink: the place service did not answer', ['error' => $e::class, 'status' => $e->getCode()]);
			return null;
		}
	}

	/**
	 * The places of a search worth offering: those close to $near first, the
	 * closest at the top, then the others as the service ranks them, which is by
	 * how well known they are.
	 *
	 * @param ?array{0: float, 1: float} $near
	 * @return list<array{lat: float, lon: float, name: string, detail: string}>
	 */
	public static function matches(string $body, ?array $near): array {
		// Flat is close enough over these distances
		$km = static fn (array $a, float $lat, float $lon): float => 111.2 * hypot($a['lat'] - $lat, ($a['lon'] - $lon) * cos(deg2rad($lat)));
		$results = json_decode($body, true);
		$close = [];
		$others = [];
		foreach (is_array($results) ? $results : [] as $result) {
			$name = $result['name'] ?? null;
			if (!is_string($name) || $name === '' || !is_numeric($result['lat'] ?? null) || !is_numeric($result['lon'] ?? null)) {
				continue;
			}
			$address = is_array($result['address'] ?? null) ? $result['address'] : [];
			$town = $address['city'] ?? $address['town'] ?? $address['municipality'] ?? null;
			$where = array_unique(array_filter(
				[$address['county'] ?? null, $address['state'] ?? null, $address['country'] ?? null],
				static fn ($part) => is_string($part) && $part !== '' && $part !== $name,
			));
			$found = [
				'lat' => round((float)$result['lat'], 5),
				'lon' => round((float)$result['lon'], 5),
				'name' => mb_substr(is_string($town) && $town !== $name ? "$name, $town" : $name, 0, EntryService::MAX_PLACE_LENGTH),
				'detail' => implode(', ', $where),
			];
			$distance = $near === null ? INF : $km($found, $near[0], $near[1]);
			if ($distance <= self::NEAR_KM) {
				$close[] = [$distance, $found];
			} else {
				$others[] = $found;
			}
		}
		usort($close, static fn (array $a, array $b) => $a[0] <=> $b[0]);

		$offered = [];
		foreach ([...array_column($close, 1), ...$others] as $found) {
			// The service knows a town also as municipality and as district
			$first = static fn (string $s): string => mb_strtolower(trim(explode(',', $s)[0]));
			foreach ($offered as $other) {
				if ($first($other['name']) === $first($found['name']) && $km($other, $found['lat'], $found['lon']) < self::SAME_KM) {
					continue 2;
				}
			}
			$offered[] = $found;
			if (count($offered) === self::OFFERED) {
				break;
			}
		}
		return $offered;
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
