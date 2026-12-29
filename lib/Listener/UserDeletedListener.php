<?php

declare(strict_types=1);

namespace OCA\Cloudink\Listener;

use OCA\Cloudink\Db\UserLock;
use OCA\Cloudink\Service\EntryService;
use OCA\Cloudink\Service\ReceivedRecordings;
use OCP\EventDispatcher\Event;
use OCP\EventDispatcher\IEventListener;
use OCP\User\Events\UserDeletedEvent;
use Psr\Log\LoggerInterface;

/**
 * @template-implements IEventListener<UserDeletedEvent>
 */
class UserDeletedListener implements IEventListener {

	public function __construct(
		private EntryService $service,
		private UserLock $lock,
		private ReceivedRecordings $recordings,
		private LoggerInterface $logger,
	) {
	}

	public function handle(Event $event): void {
		if (!$event instanceof UserDeletedEvent) {
			return;
		}
		$userId = $event->getUser()->getUID();
		// A failure here must never break Nextcloud's user deletion
		try {
			$this->service->deleteUserData($userId);
			$this->recordings->deleteUserData($userId);
			$this->lock->delete($userId);
		} catch (\Throwable $e) {
			$this->logger->error('Cloudink: cleanup of deleted user failed', ['exception' => $e, 'userId' => $userId]);
		}
	}
}
