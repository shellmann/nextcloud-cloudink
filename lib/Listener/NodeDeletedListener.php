<?php

declare(strict_types=1);

namespace OCA\Cloudink\Listener;

use OCA\Cloudink\Service\AttachmentService;
use OCA\Cloudink\Service\ReceivedRecordings;
use OCP\EventDispatcher\Event;
use OCP\EventDispatcher\IEventListener;
use OCP\Files\Events\Node\BeforeNodeDeletedEvent;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\Node;
use Psr\Log\LoggerInterface;

/**
 * A file or folder is deleted, here, in the Files app or by a sync client. If
 * it is, or holds, the file of a voice note whose upload died before it could
 * note that the note arrived, that is noted now, while it can still be read.
 *
 * Who deletes it and whose storage it is does not matter: with a shared folder
 * neither is the account that uploaded it.
 *
 * This runs for every deletion: without such an open upload it costs one query.
 *
 * @template-implements IEventListener<BeforeNodeDeletedEvent>
 */
class NodeDeletedListener implements IEventListener {
	public function __construct(
		private ReceivedRecordings $received,
		private LoggerInterface $logger,
	) {
	}

	public function handle(Event $event): void {
		if (!$event instanceof BeforeNodeDeletedEvent) {
			return;
		}
		try {
			foreach ($this->received->open() as $upload) {
				$file = $this->within($event->getNode(), $upload['file']);
				if ($file !== null && $this->holds($file, $upload['hash'])) {
					$this->received->done($upload['user'], $upload['recording']);
				}
			}
		} catch (\Throwable $e) {
			// Never in the way of the deletion itself
			$this->logger->warning('Could not check a deleted file for voice notes', ['app' => 'cloudink', 'exception' => $e]);
		}
	}

	/** The file with this id, when it is the deleted node or somewhere in it */
	private function within(Node $node, int $fileId): ?File {
		if ($node instanceof Folder) {
			$node = $node->getById($fileId)[0] ?? null;
		}
		return $node instanceof File && (int)$node->getId() === $fileId ? $node : null;
	}

	/** Whether all of the recording is in the file, not an empty or cut off one */
	private function holds(File $file, string $hash): bool {
		$stream = $file->fopen('rb');
		if ($stream === false) {
			return false;
		}
		$same = AttachmentService::hash($stream) === $hash;
		fclose($stream);
		return $same;
	}
}
