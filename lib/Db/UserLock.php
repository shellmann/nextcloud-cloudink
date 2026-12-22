<?php

declare(strict_types=1);

namespace OCA\Cloudink\Db;

use OCP\DB\Exception as DbException;
use OCP\IDBConnection;

/**
 * One change of a user's lists after the other. It is a row in the database,
 * because Nextcloud's file locking can be switched off and then locks nothing.
 */
class UserLock {
	private const TABLE = 'cloudink_locks';

	public function __construct(
		private IDBConnection $db,
	) {
	}

	/**
	 * Run something while no other request of this user does the same. It is one
	 * transaction, so a request that dies leaves no lock behind.
	 */
	public function run(string $userId, \Closure $work): mixed {
		$this->addRow($userId);
		$this->db->beginTransaction();
		try {
			// The row stays locked until the transaction ends: others wait here
			$qb = $this->db->getQueryBuilder();
			$qb->update(self::TABLE)
				->set('uses', $qb->createFunction($qb->getColumnName('uses') . ' + 1'))
				->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
				->executeStatement();
			$result = $work();
			$this->db->commit();
			return $result;
		} catch (\Throwable $e) {
			$this->db->rollBack();
			throw $e;
		}
	}

	public function delete(string $userId): void {
		$qb = $this->db->getQueryBuilder();
		$qb->delete(self::TABLE)
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->executeStatement();
	}

	/** There has to be a row before it can be locked */
	private function addRow(string $userId): void {
		$qb = $this->db->getQueryBuilder();
		$found = $qb->select('user_id')
			->from(self::TABLE)
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->executeQuery();
		$exists = $found->fetch() !== false;
		$found->closeCursor();
		if ($exists) {
			return;
		}
		$qb = $this->db->getQueryBuilder();
		try {
			$qb->insert(self::TABLE)
				->values(['user_id' => $qb->createNamedParameter($userId)])
				->executeStatement();
		} catch (DbException $e) {
			// Another request added it just now
			if ($e->getReason() !== DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
				throw $e;
			}
		}
	}
}
