<?php

declare(strict_types=1);

namespace OCA\Cloudink\Controller;

use OCA\Cloudink\AppInfo\Application;
use OCA\Cloudink\Service\EntryService;
use OCA\Cloudink\Service\InvalidInputException;
use OCA\Cloudink\Service\PlaceNameService;
use OCA\Cloudink\Service\SettingsService;
use OCA\Cloudink\Service\WeatherService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IL10N;
use OCP\IRequest;
use OCP\IUserSession;

class PlaceController extends Controller {
	private ?string $userId;

	public function __construct(
		IRequest $request,
		IUserSession $userSession,
		private EntryService $entries,
		private SettingsService $settings,
		private WeatherService $weather,
		private PlaceNameService $placeNames,
		private IL10N $l10n,
	) {
		parent::__construct(Application::APP_ID, $request);
		$this->userId = $userSession->getUser()?->getUID();
	}

	/** The places of all days, for the map */
	#[NoAdminRequired]
	public function index(): JSONResponse {
		if ($this->userId === null) {
			return new JSONResponse(['error' => 'Not authenticated'], Http::STATUS_UNAUTHORIZED);
		}
		$places = [];
		foreach ($this->entries->all($this->userId) as $entry) {
			$place = $entry->placeData();
			if (isset($place['lat'], $place['lon'])) {
				$places[] = [
					'date' => $entry->getEntryDate(),
					'lat' => $place['lat'],
					'lon' => $place['lon'],
					'name' => $place['name'] ?? '',
					'mood' => $entry->getMood(),
				];
			}
		}
		return new JSONResponse($places);
	}

	/** The town at a position. POST keeps it out of the web server's access log. */
	#[NoAdminRequired]
	#[UserRateLimit(limit: 60, period: 3600)]
	public function name(mixed $lat = null, mixed $lon = null): JSONResponse {
		if ($this->userId === null) {
			return new JSONResponse(['error' => 'Not authenticated'], Http::STATUS_UNAUTHORIZED);
		}
		// The same service as the map: the same permission
		if (!$this->settings->get($this->userId)['map']) {
			return new JSONResponse(['error' => 'The map is switched off'], Http::STATUS_FORBIDDEN);
		}
		if (!is_numeric($lat) || !is_numeric($lon) || abs((float)$lat) > 90 || abs((float)$lon) > 180) {
			return new JSONResponse(['error' => 'invalid coordinates'], Http::STATUS_BAD_REQUEST);
		}
		$language = substr($this->l10n->getLanguageCode(), 0, 2);
		return new JSONResponse(['name' => $this->placeNames->of((float)$lat, (float)$lon, $language)]);
	}

	/** Where the village or town with a typed name is */
	#[NoAdminRequired]
	#[UserRateLimit(limit: 60, period: 3600)]
	public function position(mixed $name = null, mixed $lat = null, mixed $lon = null): JSONResponse {
		if ($this->userId === null) {
			return new JSONResponse(['error' => 'Not authenticated'], Http::STATUS_UNAUTHORIZED);
		}
		if (!$this->settings->get($this->userId)['map']) {
			return new JSONResponse(['error' => 'The map is switched off'], Http::STATUS_FORBIDDEN);
		}
		$name = is_string($name) ? trim($name) : '';
		if ($name === '' || mb_strlen($name) > EntryService::MAX_PLACE_LENGTH) {
			return new JSONResponse(['error' => 'invalid name'], Http::STATUS_BAD_REQUEST);
		}
		$near = is_numeric($lat) && is_numeric($lon) && abs((float)$lat) <= 90 && abs((float)$lon) <= 180
			? [(float)$lat, (float)$lon]
			: null;
		$around = $near;
		if ($around === null) {
			// Without any place yet: the region of the user's time zone
			$zone = $this->settings->timeZone($this->userId)->getLocation();
			if ($zone !== false && $zone['country_code'] !== '??') {
				$around = [$zone['latitude'], $zone['longitude']];
			}
		}
		$language = substr($this->l10n->getLanguageCode(), 0, 2);
		return new JSONResponse(['position' => $this->placeNames->find($name, $near, $around, $language)]);
	}

	/** Look up and keep the weather of a day with a place */
	#[NoAdminRequired]
	#[UserRateLimit(limit: 60, period: 3600)]
	public function weather(string $date): JSONResponse {
		if ($this->userId === null) {
			return new JSONResponse(['error' => 'Not authenticated'], Http::STATUS_UNAUTHORIZED);
		}
		if (!$this->settings->get($this->userId)['weather']) {
			return new JSONResponse(['error' => 'The weather is switched off'], Http::STATUS_FORBIDDEN);
		}
		try {
			$entry = $this->entries->get($this->userId, $date);
		} catch (InvalidInputException $e) {
			return new JSONResponse(['error' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
		}
		$place = $entry?->placeData() ?? [];
		if (isset($place['lat'], $place['lon'])) {
			$found = $this->weather->of($place['lat'], $place['lon'], $date, $this->settings->now($this->userId));
			if ($found !== null) {
				$entry = $this->entries->setWeather($entry, $found);
			}
		}
		return new JSONResponse(['weather' => $entry?->weatherData() ?: null]);
	}
}
