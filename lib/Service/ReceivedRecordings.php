<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

use OCP\AppFramework\Utility\ITimeFactory;
use OCP\DB\Exception as DbException;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/**
 * Which voice notes have arrived. A browser that can neither delete its copy
 * nor note that it was sent sends it again on a later visit, however much
 * later; also a file that was deleted in the meantime must not come back then.
 *
 * A request claims a recording before it stores it. The row is unique, so of
 * two requests with the same one only one stores it.
 *
 * A row is open (done = 0) or stored (done = 1):
 *
 *   no row  claim()                       open, held for this request
 *   open    storing(file)                 open, the file that takes it noted
 *   open    storing(null)                 open, without a file again
 *   open    release(), or ten minutes     open, free to be claimed again
 *   open    done()                        stored
 *   stored  nothing                       until the account is deleted
 *
 * receive() takes a request through these. done() also comes from
 * NodeDeletedListener: a server can die after storing the file and before
 * done(). The open row names the file it made and what belongs in it, so that
 * deleting that file still counts as received. Another file with the same
 * content does not, and whose storage it lies in does not matter.
 */
class ReceivedRecordings {
	private const TABLE = 'cloudink_recordings';
	/** A claim this old belongs to a request that died */
	private const ABANDONED_AFTER = 600;

	public function __construct(
		private IDBConnection $db,
		private ITimeFactory $time,
	) {
	}

	/** An id as the browser makes it: time and chance */
	public static function isId(mixed $id): bool {
		return is_string($id) && preg_match('/^\d{1,16}-[a-z0-9]{1,12}$/D', $id) === 1;
	}

	/**
	 * Store a voice note unless it has arrived before.
	 *
	 * @param string $hash SHA-256 of the recording
	 * @param \Closure(\Closure(?int): void, ?int): void $store puts it into a file;
	 * told how to note that file, and the one an earlier request made
	 * @throws InvalidInputException while another request is storing it
	 */
	public function receive(string $userId, string $id, string $hash, \Closure $store): void {
		$claim = $this->claim($userId, $id, $hash);
		if ($claim->state === ClaimState::Stored) {
			return;
		}
		if ($claim->state === ClaimState::Busy) {
			throw new InvalidInputException('the recording is being stored already');
		}
		try {
			$store(fn (?int $fileId) => $this->storing($userId, $id, $fileId), $claim->earlierFile);
		} catch (\Throwable $e) {
			$this->release($userId, $id, $claim->claimedAt);
			throw $e;
		}
		$this->done($userId, $id);
	}

	/** @param string $hash SHA-256 of the recording */
	public function claim(string $userId, string $id, string $hash): Claim {
		$now = $this->time->getTime();
		$qb = $this->db->getQueryBuilder();
		try {
			$qb->insert(self::TABLE)
				->values([
					'user_id' => $qb->createNamedParameter($userId),
					'recording_id' => $qb->createNamedParameter($id),
					'claimed_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
					'done' => $qb->createNamedParameter(0, IQueryBuilder::PARAM_INT),
					'content_hash' => $qb->createNamedParameter($hash),
				])
				->executeStatement();
			return Claim::claimed($now);
		} catch (DbException $e) {
			if ($e->getReason() !== DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
				throw $e;
			}
		}

		$qb = $this->db->getQueryBuilder();
		$found = $qb->select('done', 'file_id')
			->from(self::TABLE)
			->where(...$this->row($qb, $userId, $id))
			->executeQuery();
		$row = $found->fetch();
		$found->closeCursor();
		if ($row !== false && (int)$row['done'] === 1) {
			return Claim::stored();
		}
		$earlier = isset($row['file_id']) ? (int)$row['file_id'] : null;

		// Take over from a request that died, if no other does so first
		$qb = $this->db->getQueryBuilder();
		$taken = $qb->update(self::TABLE)
			->set('claimed_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
			->where(...$this->row($qb, $userId, $id))
			->andWhere($qb->expr()->eq('done', $qb->createNamedParameter(0, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->lt('claimed_at', $qb->createNamedParameter($now - self::ABANDONED_AFTER, IQueryBuilder::PARAM_INT)))
			->executeStatement();
		return $taken === 1 ? Claim::claimed($now, $earlier) : Claim::busy();
	}

	/** The claimed recording is stored */
	public function done(string $userId, string $id): void {
		$qb = $this->db->getQueryBuilder();
		$this->stored($qb)
			->where(...$this->row($qb, $userId, $id))
			->executeStatement();
	}

	/**
	 * It could not be stored: the next request may try. Only the own claim is
	 * given up: after a long stall another request may have taken over.
	 *
	 * The row stays, as if its request had died long ago. A request that stalled
	 * and stores it after all still finds it to mark as done.
	 */
	public function release(string $userId, string $id, int $claimed): void {
		$qb = $this->db->getQueryBuilder();
		$qb->update(self::TABLE)
			->set('claimed_at', $qb->createNamedParameter(0, IQueryBuilder::PARAM_INT))
			->where(...$this->row($qb, $userId, $id))
			->andWhere($qb->expr()->eq('done', $qb->createNamedParameter(0, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('claimed_at', $qb->createNamedParameter($claimed, IQueryBuilder::PARAM_INT)))
			->executeStatement();
	}

	/** The claimed recording goes into this file; null: it did not get there */
	public function storing(string $userId, string $id, ?int $fileId): void {
		$qb = $this->db->getQueryBuilder();
		$qb->update(self::TABLE)
			->set('file_id', $qb->createNamedParameter($fileId, IQueryBuilder::PARAM_INT))
			->where(...$this->row($qb, $userId, $id))
			->executeStatement();
	}

	/**
	 * Uploads that made a file and were never noted as done, of all users
	 *
	 * @return list<array{user: string, recording: string, file: int, hash: string}>
	 */
	public function open(): array {
		$qb = $this->db->getQueryBuilder();
		$found = $qb->select('user_id', 'recording_id', 'file_id', 'content_hash')
			->from(self::TABLE)
			->where($qb->expr()->isNotNull('file_id'))
			->executeQuery();
		$open = [];
		while ($row = $found->fetch()) {
			$open[] = [
				'user' => (string)$row['user_id'],
				'recording' => (string)$row['recording_id'],
				'file' => (int)$row['file_id'],
				'hash' => (string)$row['content_hash'],
			];
		}
		$found->closeCursor();
		return $open;
	}

	public function deleteUserData(string $userId): void {
		$qb = $this->db->getQueryBuilder();
		$qb->delete(self::TABLE)
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->executeStatement();
	}

	/** File and content are only kept while the upload is open */
	private function stored(IQueryBuilder $qb): IQueryBuilder {
		return $qb->update(self::TABLE)
			->set('done', $qb->createNamedParameter(1, IQueryBuilder::PARAM_INT))
			->set('file_id', $qb->createNamedParameter(null))
			->set('content_hash', $qb->createNamedParameter(null));
	}

	private function row(IQueryBuilder $qb, string $userId, string $id): array {
		return [
			$qb->expr()->eq('user_id', $qb->createNamedParameter($userId)),
			$qb->expr()->eq('recording_id', $qb->createNamedParameter($id)),
		];
	}
}
