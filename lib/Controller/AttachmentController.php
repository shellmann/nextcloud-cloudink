<?php

declare(strict_types=1);

namespace OCA\Cloudink\Controller;

use OCA\Cloudink\AppInfo\Application;
use OCA\Cloudink\Service\AttachmentService;
use OCA\Cloudink\Service\EntryService;
use OCA\Cloudink\Service\InvalidInputException;
use OCA\Cloudink\Service\ReceivedRecordings;
use OCA\Cloudink\Service\SettingsService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\JSONResponse;
use OCP\Files\NotPermittedException;
use OCP\IRequest;
use OCP\IUserSession;

class AttachmentController extends Controller {
	private ?string $userId;

	public function __construct(
		IRequest $request,
		IUserSession $userSession,
		private AttachmentService $attachments,
		private SettingsService $settings,
		private ReceivedRecordings $received,
	) {
		parent::__construct(Application::APP_ID, $request);
		$this->userId = $userSession->getUser()?->getUID();
	}

	#[NoAdminRequired]
	public function index(string $date): JSONResponse {
		return $this->run($date, static function (): void {
		});
	}

	#[NoAdminRequired]
	public function create(string $date): JSONResponse {
		return $this->run($date, function (string $uid, array $folders, string $date): void {
			$file = $this->request->getUploadedFile('file');
			if (!is_array($file) || ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK
				|| !is_uploaded_file((string)$file['tmp_name'])) {
				throw new InvalidInputException('upload failed');
			}
			if (filesize($file['tmp_name']) > AttachmentService::MAX_BYTES) {
				throw new InvalidInputException('file too large');
			}
			$name = (string)$file['name'];
			$content = fopen($file['tmp_name'], 'rb');
			$recording = $this->request->getParam('recording');
			if (!ReceivedRecordings::isId($recording)) {
				$this->attachments->add($uid, $folders, $date, $name, $content);
				return;
			}
			// A voice note that arrived before is not stored a second time
			$this->received->receive(
				$uid,
				$recording,
				(string)hash_file('sha256', $file['tmp_name']),
				fn (\Closure $note, ?int $earlier) => $this->attachments->add($uid, $folders, $date, $name, $content, $note, $earlier),
			);
		});
	}

	#[NoAdminRequired]
	public function destroy(string $date, int $id): JSONResponse {
		return $this->run($date, function (string $uid, array $folders, string $date) use ($id): void {
			$this->attachments->delete($uid, $folders, $date, $id);
		});
	}

	/** Every action answers with the day's files */
	private function run(string $date, callable $action): JSONResponse {
		if ($this->userId === null) {
			return new JSONResponse(['error' => 'Not authenticated'], Http::STATUS_UNAUTHORIZED);
		}
		try {
			$date = EntryService::validDate($date);
			$folders = $this->settings->attachmentFolders($this->userId);
			$action($this->userId, $folders, $date);
			return new JSONResponse($this->attachments->list($this->userId, $folders, $date));
		} catch (InvalidInputException $e) {
			return new JSONResponse(['error' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
		} catch (NotPermittedException) {
			// Also when the storage is full or the folder is read-only
			return new JSONResponse(['error' => 'not permitted'], Http::STATUS_FORBIDDEN);
		}
	}
}
