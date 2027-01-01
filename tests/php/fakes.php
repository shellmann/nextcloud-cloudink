<?php

// Stand-ins that keep in memory what Nextcloud would keep in its database

declare(strict_types=1);

/** A clock that only moves when told to */
class FakeClock implements OCP\AppFramework\Utility\ITimeFactory {
	public int $now = 1000000;

	public function getTime(): int {
		return $this->now;
	}
}

class FakeHasher implements OCP\Security\IHasher {
	public function hash(string $message): string {
		return 'hashed:' . strrev($message);
	}

	public function verify(string $message, string $hash): bool {
		return $hash === $this->hash($message);
	}
}

/** The settings of the users; only the calls LockService makes */
class FakeUserConfig implements OCP\Config\IUserConfig {
	public array $values = [];

	public function getValueString(string $user, string $app, string $key, string $default = '', bool $lazy = false): string {
		return $this->values[$user][$key] ?? $default;
	}

	public function setValueString(string $user, string $app, string $key, string $value, bool $lazy = false, int $flags = 0): bool {
		$this->values[$user][$key] = $value;
		return true;
	}

	public function getValueBool(string $user, string $app, string $key, bool $default = false, bool $lazy = false): bool {
		return $this->values[$user][$key] ?? $default;
	}

	public function getValueInt(string $user, string $app, string $key, int $default = 0, bool $lazy = false): int {
		return $this->values[$user][$key] ?? $default;
	}

	public function setValueInt(string $user, string $app, string $key, int $value, bool $lazy = false, int $flags = 0): bool {
		$this->values[$user][$key] = $value;
		return true;
	}

	public function deleteUserConfig(string $user, string $app, string $key): void {
		unset($this->values[$user][$key]);
	}

	public function clearCache(string $user, bool $reload = false): void {
	}
}

class FakeLock extends OCA\Cloudink\Db\UserLock {
	public function __construct() {
	}

	public function run(string $userId, \Closure $work): mixed {
		return $work();
	}
}

class FakeApps implements OCP\App\IAppManager {
	public function __construct(private string $version) {
	}

	public function getAppVersion(string $appId, bool $useCache = true): string {
		return $this->version;
	}
}

class FakeEntries extends OCA\Cloudink\Db\EntryMapper {
	public function __construct(private int $count) {
	}

	public function countByUser(string $userId): int {
		return $this->count;
	}
}

/** Lets another request finish while this one waits for the lock */
class BeatenLock extends FakeLock {
	public ?Closure $first = null;

	public function run(string $userId, Closure $work): mixed {
		$first = $this->first;
		$this->first = null;
		$first && $first();
		return $work();
	}
}

/** One table with a unique key over user and recording */
class FakeTable implements OCP\IDBConnection {
	public array $rows = [];

	public function getQueryBuilder(): FakeQuery {
		return new FakeQuery($this);
	}
}

class FakeQuery implements OCP\DB\QueryBuilder\IQueryBuilder {
	private string $action = '';
	private array $values = [];
	private array $where = [];
	private array $columns = [];

	public function __construct(
		private FakeTable $table,
	) {
	}

	public function insert(string $table): self {
		$this->action = 'insert';
		return $this;
	}

	public function update(string $table): self {
		$this->action = 'update';
		return $this;
	}

	public function delete(string $table): self {
		$this->action = 'delete';
		return $this;
	}

	public function select(string ...$columns): self {
		$this->action = 'select';
		$this->columns = $columns;
		return $this;
	}

	public function from(string $table): self {
		return $this;
	}

	public function values(array $values): self {
		$this->values = $values;
		return $this;
	}

	public function set(string $column, mixed $value): self {
		$this->values[$column] = $value;
		return $this;
	}

	public function createNamedParameter(mixed $value, int $type = 0): mixed {
		return $value;
	}

	public function expr(): self {
		return $this;
	}

	public function eq(string $column, mixed $value): \Closure {
		return static fn (array $row) => $row[$column] === $value;
	}

	public function isNotNull(string $column): \Closure {
		return static fn (array $row) => ($row[$column] ?? null) !== null;
	}

	public function lt(string $column, mixed $value): \Closure {
		return static fn (array $row) => $row[$column] < $value;
	}

	public function where(\Closure ...$conditions): self {
		$this->where = [...$this->where, ...$conditions];
		return $this;
	}

	public function andWhere(\Closure ...$conditions): self {
		return $this->where(...$conditions);
	}

	private function matching(): array {
		return array_filter($this->table->rows, fn (array $row) => array_reduce(
			$this->where,
			static fn (bool $all, \Closure $condition) => $all && $condition($row),
			true,
		));
	}

	public function executeStatement(): int {
		if ($this->action === 'insert') {
			$key = $this->values['user_id'] . "\0" . $this->values['recording_id'];
			if (isset($this->table->rows[$key])) {
				throw new OCP\DB\Exception('taken');
			}
			$this->table->rows[$key] = $this->values;
			return 1;
		}
		$found = $this->matching();
		foreach (array_keys($found) as $key) {
			if ($this->action === 'delete') {
				unset($this->table->rows[$key]);
			} else {
				$this->table->rows[$key] = $this->values + $this->table->rows[$key];
			}
		}
		return count($found);
	}

	public function executeQuery(): object {
		$columns = array_flip($this->columns);
		$found = array_map(static fn (array $row) => array_intersect_key($row, $columns), array_values($this->matching()));
		return new class($found) {
			public function __construct(
				private array $rows,
			) {
			}

			public function fetch(): array|false {
				return array_shift($this->rows) ?? false;
			}

			public function fetchOne(): mixed {
				$row = $this->fetch();
				return $row === false ? false : reset($row);
			}

			public function closeCursor(): void {
			}
		};
	}
}
