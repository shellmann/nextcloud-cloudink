<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

use OCP\Http\Client\IClientService;
use Psr\Log\LoggerInterface;

/**
 * The weather of a day at a place, from Open-Meteo. The only request of the app
 * that leaves the server: only when the user switched it on, with coordinates
 * rounded to about a kilometre and nothing about the user.
 */
class WeatherService {
	/** Older days come from the archive */
	private const FORECAST_DAYS = 80;

	public function __construct(
		private IClientService $clientService,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * @return array{code: int, max: float, min: float}|null null when unknown
	 */
	public function of(float $lat, float $lon, string $date, \DateTimeImmutable $now): ?array {
		$age = (new \DateTimeImmutable($date))->diff(new \DateTimeImmutable($now->format('Y-m-d')));
		$days = $age->invert ? -$age->days : $age->days;
		if ($days < 0) {
			return null;
		}
		$url = $days > self::FORECAST_DAYS
			? 'https://archive-api.open-meteo.com/v1/archive'
			: 'https://api.open-meteo.com/v1/forecast';
		try {
			$response = $this->clientService->newClient()->get($url, [
				'query' => [
					'latitude' => number_format($lat, 2, '.', ''),
					'longitude' => number_format($lon, 2, '.', ''),
					'start_date' => $date,
					'end_date' => $date,
					'daily' => 'weather_code,temperature_2m_max,temperature_2m_min',
					'timezone' => 'auto',
				],
				'timeout' => 6,
				// A redirect could lead away from https, with the position in its address
				'allow_redirects' => false,
			]);
			return self::read((string)$response->getBody());
		} catch (\Exception $e) {
			// Not the exception itself: its message holds the address with the position
			$this->logger->info('Cloudink: no weather', ['error' => $e::class, 'status' => $e->getCode()]);
			return null;
		}
	}

	/** @return array{code: int, max: float, min: float}|null */
	public static function read(string $body): ?array {
		$daily = json_decode($body, true)['daily'] ?? [];
		$code = $daily['weather_code'][0] ?? null;
		$max = $daily['temperature_2m_max'][0] ?? null;
		$min = $daily['temperature_2m_min'][0] ?? null;
		if (!is_numeric($code) || !is_numeric($max) || !is_numeric($min)) {
			return null;
		}
		return ['code' => (int)$code, 'max' => (float)$max, 'min' => (float)$min];
	}
}
