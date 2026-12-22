<?php

declare(strict_types=1);

namespace OCA\Cloudink\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * v0.1.0 — journal entries, one row per user and day.
 *
 * entry_date is a 'YYYY-MM-DD' string, not a DATE column: it sorts correctly,
 * and "on this day" can match '%-MM-DD' with LIKE on SQLite, MySQL/MariaDB
 * and PostgreSQL alike, without database-specific date functions.
 */
class Version000001Date20261221 extends SimpleMigrationStep {

	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if ($schema->hasTable('cloudink_entries')) {
			return null;
		}

		$table = $schema->createTable('cloudink_entries');
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
		$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => 64]);
		$table->addColumn('entry_date', Types::STRING, ['notnull' => true, 'length' => 10]);
		$table->addColumn('content', Types::TEXT, ['notnull' => false]);
		$table->addColumn('mood', Types::SMALLINT, ['notnull' => false]);
		$table->addColumn('mood_word', Types::STRING, ['notnull' => false, 'length' => 40]);
		$table->addColumn('created_at', Types::BIGINT, ['notnull' => true, 'default' => 0]);
		$table->addColumn('updated_at', Types::BIGINT, ['notnull' => true, 'default' => 0]);

		$table->setPrimaryKey(['id']);
		$table->addUniqueIndex(['user_id', 'entry_date'], 'cloudink_entries_user_date');

		return $schema;
	}
}
