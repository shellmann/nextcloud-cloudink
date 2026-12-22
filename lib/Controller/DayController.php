<?php

declare(strict_types=1);

namespace OCA\Cloudink\Controller;

use OCA\Cloudink\AppInfo\Application;
use OCA\Cloudink\Day\CalendarDay;
use OCA\Cloudink\Service\EntryService;
use OCA\Cloudink\Service\InvalidInputException;
use OCA\Cloudink\Service\SettingsService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
use OCP\IUserSession;
use Psr\Container\ContainerInterface;
use Psr\Log\LoggerInterface;

class DayController extends Controller {
	private ?string $userId;

	public function __construct(
		IRequest $request,
		IUserSession $userSession,
		private SettingsService $settings,
		private ContainerInterface $container,
		private LoggerInterface $logger,
	) {
		parent::__construct(Application::APP_ID, $request);
		$this->userId = $userSession->getUser()?->getUID();
	}

	/** What else happened on a day: calendar events. MovieDB is asked by the browser itself. */
	#[NoAdminRequired]
	public function show(string $date): JSONResponse {
		if ($this->userId === null) {
			return new JSONResponse(['error' => 'Not authenticated'], Http::STATUS_UNAUTHORIZED);
		}
		try {
			$date = EntryService::validDate($date);
		} catch (InvalidInputException $e) {
			return new JSONResponse(['error' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
		}
		$settings = $this->settings->get($this->userId);
		$events = [];
		if ($settings['events']) {
			try {
				// Fetched only here, so that the rest works without the calendar
				$events = $this->container->get(CalendarDay::class)
					->events($this->userId, $date, $this->settings->timeZone($this->userId));
			} catch (\Throwable $e) {
				$this->logger->warning('Cloudink: could not read the calendar', ['exception' => $e]);
			}
		}
		return new JSONResponse(['events' => $events]);
	}
}
