<?php

declare(strict_types=1);

namespace OCA\Cloudink\Db;

use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Db\QBMapper;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/**
 * @extends QBMapper<Entry>
 */
class EntryMapper extends QBMapper {

	public function __construct(IDBConnection $db) {
		parent::__construct($db, 'cloudink_entries', Entry::class);
	}

	public function findByDate(string $userId, string $date): ?Entry {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->andWhere($qb->expr()->eq('entry_date', $qb->createNamedParameter($date)));
		try {
			return $this->findEntity($qb);
		} catch (DoesNotExistException) {
			return null;
		}
	}

	/**
	 * Write the entry only if nobody else has written it since it was read. The
	 * database does check and write in one step, so of two requests that read
	 * the same entry only one succeeds.
	 */
	public function updateIfUnchanged(Entry $entry): bool {
		$qb = $this->db->getQueryBuilder();
		$revision = (int)$entry->getRevision();
		$value = fn (mixed $v, int $type = IQueryBuilder::PARAM_STR) => $qb->createNamedParameter($v, $v === null ? IQueryBuilder::PARAM_NULL : $type);
		$qb->update($this->getTableName())
			->set('content', $value($entry->getContent()))
			->set('mood', $value($entry->getMood(), IQueryBuilder::PARAM_INT))
			->set('mood_word', $value($entry->getMoodWord()))
			->set('activities', $value($entry->getActivities()))
			->set('place', $value($entry->getPlace()))
			->set('prompts', $value($entry->getPrompts()))
			->set('weather', $value($entry->getWeather()))
			->set('updated_at', $value($entry->getUpdatedAt(), IQueryBuilder::PARAM_INT))
			->set('revision', $value($revision + 1, IQueryBuilder::PARAM_INT))
			->where($qb->expr()->eq('id', $qb->createNamedParameter($entry->getId(), IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('revision', $qb->createNamedParameter($revision, IQueryBuilder::PARAM_INT)));
		if ($qb->executeStatement() !== 1) {
			return false;
		}
		$entry->setRevision($revision + 1);
		return true;
	}

	/** Like updateIfUnchanged(), for a day that became empty */
	public function deleteIfUnchanged(Entry $entry): bool {
		$qb = $this->db->getQueryBuilder();
		$qb->delete($this->getTableName())
			->where($qb->expr()->eq('id', $qb->createNamedParameter($entry->getId(), IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('revision', $qb->createNamedParameter((int)$entry->getRevision(), IQueryBuilder::PARAM_INT)));
		return $qb->executeStatement() === 1;
	}

	/**
	 * Entries between two dates (inclusive), oldest first.
	 *
	 * @return Entry[]
	 */
	public function findRange(string $userId, string $from, string $to): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->andWhere($qb->expr()->gte('entry_date', $qb->createNamedParameter($from)))
			->andWhere($qb->expr()->lte('entry_date', $qb->createNamedParameter($to)))
			->orderBy('entry_date', 'ASC');
		return $this->findEntities($qb);
	}

	/**
	 * The newest entries before a date, or the newest of all.
	 *
	 * @param string $before 'Y-m-d' or ''
	 * @return Entry[]
	 */
	public function findBefore(string $userId, string $before, int $limit): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->orderBy('entry_date', 'DESC')
			->setMaxResults($limit);
		if ($before !== '') {
			$qb->andWhere($qb->expr()->lt('entry_date', $qb->createNamedParameter($before)));
		}
		return $this->findEntities($qb);
	}

	/**
	 * Entries of earlier years on the same month and day, newest first.
	 *
	 * @return Entry[]
	 */
	public function findSameDayEarlierYears(string $userId, string $date): array {
		$qb = $this->db->getQueryBuilder();
		$monthDay = substr($date, 4); // '-MM-DD'
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->andWhere($qb->expr()->like('entry_date', $qb->createNamedParameter('%' . $this->db->escapeLikeParameter($monthDay))))
			->andWhere($qb->expr()->lt('entry_date', $qb->createNamedParameter($date)))
			->orderBy('entry_date', 'DESC');
		return $this->findEntities($qb);
	}

	/**
	 * Entries containing every word in the text or the mood word, newest first.
	 *
	 * @param string[] $words
	 * @return Entry[]
	 */
	public function search(string $userId, array $words, int $limit): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->orderBy('entry_date', 'DESC')
			->setMaxResults($limit);
		$like = fn (string $word) => $qb->createNamedParameter('%' . $this->db->escapeLikeParameter($word) . '%');
		foreach ($words as $word) {
			// Markdown stores characters such as * or _ with a backslash
			$escaped = addcslashes($word, '\\`*_[]<>~');
			$matches = [
				$qb->expr()->iLike('content', $like($word)),
				$qb->expr()->iLike('mood_word', $like($word)),
			];
			if ($escaped !== $word) {
				$matches[] = $qb->expr()->iLike('content', $like($escaped));
			}
			$qb->andWhere($qb->expr()->orX(...$matches));
		}
		return $this->findEntities($qb);
	}

	/**
	 * Every entry of a user, oldest first (export).
	 *
	 * @return Entry[]
	 */
	public function findAll(string $userId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->orderBy('entry_date', 'ASC');
		return $this->findEntities($qb);
	}

	/**
	 * Date, mood, word and activities of every day that has one of them, without
	 * the texts.
	 *
	 * @return list<array{date: string, mood: int|null, moodWord: string|null, activities: string[], weather: ?array}>
	 */
	public function findMoods(string $userId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('entry_date', 'mood', 'mood_word', 'activities', 'weather', 'place')
			->from($this->getTableName())
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->andWhere($qb->expr()->orX(
				$qb->expr()->isNotNull('mood'),
				$qb->expr()->isNotNull('mood_word'),
				$qb->expr()->isNotNull('activities'),
			))
			->orderBy('entry_date', 'ASC');
		$result = $qb->executeQuery();
		$moods = [];
		while (($row = $result->fetch()) !== false) {
			$place = json_decode((string)($row['place'] ?? ''), true) ?: [];
			$moods[] = [
				'date' => (string)$row['entry_date'],
				'mood' => $row['mood'] === null ? null : (int)$row['mood'],
				'moodWord' => $row['mood_word'] === null ? null : (string)$row['mood_word'],
				'activities' => json_decode((string)($row['activities'] ?? '[]'), true) ?: [],
				'weather' => Entry::pinAside($place) ? null : (json_decode((string)($row['weather'] ?? ''), true) ?: null),
			];
		}
		$result->closeCursor();
		return $moods;
	}

	/**
	 * Entries of one month and day in all years, newest first.
	 *
	 * @param string $monthDay 'MM-DD'
	 * @return Entry[]
	 */
	public function findByMonthDay(string $userId, string $monthDay): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->andWhere($qb->expr()->like('entry_date', $qb->createNamedParameter('%-' . $this->db->escapeLikeParameter($monthDay))))
			->orderBy('entry_date', 'DESC');
		return $this->findEntities($qb);
	}

	/**
	 * Dates with an entry, newest first, up to $limit (for the streak).
	 *
	 * @return string[]
	 */
	public function findRecentDates(string $userId, int $limit): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('entry_date')
			->from($this->getTableName())
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
			->orderBy('entry_date', 'DESC')
			->setMaxResults($limit);
		$result = $qb->executeQuery();
		$dates = [];
		while (($row = $result->fetch()) !== false) {
			$dates[] = (string)$row['entry_date'];
		}
		$result->closeCursor();
		return $dates;
	}

	public function countByUser(string $userId): int {
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*', 'cnt'))
			->from($this->getTableName())
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)));
		$result = $qb->executeQuery();
		$count = (int)$result->fetchOne();
		$result->closeCursor();
		return $count;
	}

	public function deleteByUser(string $userId): void {
		$qb = $this->db->getQueryBuilder();
		$qb->delete($this->getTableName())
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)));
		$qb->executeStatement();
	}
}
