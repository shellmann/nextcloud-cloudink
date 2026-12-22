<?php

declare(strict_types=1);

namespace OCA\Cloudink\Controller;

use OCA\Cloudink\AppInfo\Application;
use OCA\Cloudink\Service\AttachmentService;
use OCA\Cloudink\Service\EntryService;
use OCA\Cloudink\Service\InvalidInputException;
use OCA\Cloudink\Service\PhotoService;
use OCA\Cloudink\Service\SettingsService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
use OCP\IUserSession;
use Psr\Log\LoggerInterface;

class PhotoController extends Controller {
	private ?string $userId;

	public function __construct(
		IRequest $request,
		IUserSession $userSession,
		private PhotoService $photos,
		private SettingsService $settings,
		private AttachmentService $attachments,
		private LoggerInterface $logger,
	) {
		parent::__construct(Application::APP_ID, $request);
		$this->userId = $userSession->getUser()?->getUID();
	}

	/**
	 * Photos of earlier years' same day.
	 *
	 * @param bool $folder false when the browser takes the photo folder's part from Memories
	 */
	#[NoAdminRequired]
	public function onThisDay(string $date, bool $folder = true): JSONResponse {
		return $this->run($date, function (string $uid, string $date) use ($folder): array {
			$days = [];
			$attached = $this->orNone(fn () => $this->attachments->imagesOnThisDay($uid, $this->settings->attachmentFolders($uid), $date));
			$ids = [];
			foreach ($attached as $day) {
				array_push($ids, ...array_column($day['photos'], 'id'));
			}
			// Attached photos first, then the ones from the photo folder
			foreach ([
				...$attached,
				...($folder ? $this->photos->onThisDay($uid, $this->settings->get($uid)['photoFolder'], $date, $ids) : []),
			] as $day) {
				$merged = $days[$day['date']] ?? ['date' => $day['date'], 'photos' => [], 'more' => 0];
				// A photo can be in both places
				foreach ($day['photos'] as $photo) {
					$merged['photos'][$photo['id']] = $photo;
				}
				$merged['more'] += $day['more'];
				$days[$day['date']] = $merged;
			}
			krsort($days);
			return array_map(
				static fn (array $day) => ['photos' => array_values($day['photos'])] + $day,
				array_values($days),
			);
		});
	}

	/**
	 * Photos of the photo folder taken on the day itself, without the attached ones
	 *
	 * @param bool $all every one of them, not only the first few and a number
	 */
	#[NoAdminRequired]
	public function day(string $date, bool $all = false): JSONResponse {
		return $this->run($date, function (string $uid, string $date) use ($all): array {
			$attached = $this->orNone(fn () => $this->attachments->list($uid, $this->settings->attachmentFolders($uid), $date));
			$found = $this->photos->takenOn($uid, $this->settings->get($uid)['photoFolder'], [$date], array_column($attached, 'id'), $all);
			return ['photos' => $found[0]['photos'] ?? [], 'more' => $found[0]['more'] ?? 0];
		});
	}

	/** A problem with the attachments must not hide the other photos */
	private function orNone(callable $attachments): array {
		try {
			return $attachments();
		} catch (\Throwable $e) {
			$this->logger->warning('Cloudink: could not list the attached photos', ['exception' => $e]);
			return [];
		}
	}

	private function run(string $date, callable $action): JSONResponse {
		if ($this->userId === null) {
			return new JSONResponse(['error' => 'Not authenticated'], Http::STATUS_UNAUTHORIZED);
		}
		try {
			$date = EntryService::validDate($date);
		} catch (InvalidInputException $e) {
			return new JSONResponse(['error' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
		}
		return new JSONResponse($action($this->userId, $date));
	}
}
