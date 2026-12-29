<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

use OCA\Cloudink\AppInfo\Application;
use OCP\IAppConfig;
use Psr\Log\LoggerInterface;

/**
 * Where the map pictures and the place search come from. OpenStreetMap, unless
 * the administrator names others, as its usage policy asks to be possible
 * without an update:
 *
 *   occ config:app:set cloudink nominatim_url --value=https://…
 *   occ config:app:set cloudink tile_url --value=https://…/{z}/{x}/{y}.png
 *   occ config:app:set cloudink tile_attribution --value="…"
 *
 * An address that is not valid switches the map off: whoever named another
 * service does not want OpenStreetMap asked instead.
 */
class ServiceAddresses {
	private const SEARCH = 'https://nominatim.openstreetmap.org';
	private const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

	/** @var array<string, true> addresses already reported as not valid */
	private array $reported = [];

	public function __construct(
		private IAppConfig $config,
		private LoggerInterface $logger,
	) {
	}

	/** Base address of a Nominatim service, without a slash at the end; null when not valid */
	public function search(): ?string {
		return $this->address('nominatim_url', self::SEARCH, self::cleanSearch(...));
	}

	/** Address of the map pictures, with {z}, {x} and {y}; null when not valid */
	public function tiles(): ?string {
		return $this->address('tile_url', self::TILES, self::cleanTiles(...));
	}

	/** Which services the map asks now; '' when an address is not valid */
	public function recipients(): string {
		$tiles = $this->tiles();
		$search = $this->search();
		return $tiles === null || $search === null ? '' : self::identify($tiles, $search);
	}

	/**
	 * The whole addresses, as one host can offer several services; hashed, as
	 * they may hold a key.
	 */
	public static function identify(string $tiles, string $search): string {
		return hash('sha256', "$tiles $search");
	}

	/**
	 * Whether the agreement to the map holds for those who are asked now.
	 *
	 * @param string $consent the recipients somebody agreed to; '' from before
	 * this was noted, when it could only be OpenStreetMap
	 */
	public static function agreed(string $consent, string $recipients): bool {
		return $recipients === ($consent === '' ? self::identify(self::TILES, self::SEARCH) : $consent);
	}

	/** @return array{id: string, tiles: string, attribution: string, tileService: string, searchService: string} */
	public function forPage(): array {
		$tiles = $this->tiles() ?? '';
		return [
			// Sent back with an agreement, to say what was shown
			'id' => $this->recipients(),
			'tiles' => $tiles,
			'attribution' => trim($this->read('tile_attribution')),
			'tileService' => self::name($tiles),
			'searchService' => self::name($this->search() ?? ''),
		];
	}

	private function read(string $key): string {
		return $this->config->getValueString(Application::APP_ID, $key, '');
	}

	/** @param \Closure(string): ?string $clean */
	private function address(string $key, string $default, \Closure $clean): ?string {
		$set = trim($this->read($key));
		if ($set === '') {
			return $default;
		}
		$url = $clean($set);
		if ($url === null && !isset($this->reported[$key])) {
			$this->reported[$key] = true;
			// Without the address itself: it may hold a key
			$this->logger->warning('Cloudink: the map is off, {key} is not a valid https address', ['key' => $key]);
		}
		return $url;
	}

	/** @return ?string null when it is no address of a service */
	public static function cleanSearch(string $url): ?string {
		$url = rtrim(trim($url), '/');
		return preg_match('#^https://[A-Za-z0-9.\-]+(:\d+)?(/[A-Za-z0-9._~\-/]*)?$#', $url) === 1 ? $url : null;
	}

	/** @return ?string null when the browser could not load pictures from it */
	public static function cleanTiles(string $url): ?string {
		$url = trim($url);
		// Only https, and nothing to fill in but the position of a picture
		if (preg_match('#^https://[A-Za-z0-9.\-]+(:\d+)?/[^\s"\'<>]*$#', $url) !== 1) {
			return null;
		}
		foreach (['{z}', '{x}', '{y}'] as $part) {
			if (!str_contains($url, $part)) {
				return null;
			}
		}
		return preg_match('/[{}]/', str_replace(['{z}', '{x}', '{y}'], '', $url)) === 1 ? null : $url;
	}

	/** "https://host:port" of an address */
	public static function origin(string $url): string {
		preg_match('#^https?://[^/]+#', $url, $found);
		return $found[0] ?? '';
	}

	/** What to call a service in a text: its host, for OpenStreetMap the known name */
	public static function name(string $url): string {
		$host = (string)preg_replace('#^https?://#', '', self::origin($url));
		return $host === 'openstreetmap.org' || str_ends_with($host, '.openstreetmap.org') ? 'openstreetmap.org' : $host;
	}
}
