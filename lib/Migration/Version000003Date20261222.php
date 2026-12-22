<?php

declare(strict_types=1);

namespace OCA\Cloudink\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/** v0.7.1 — a row per user to lock, see OCA\Cloudink\Db\UserLock */
class Version000003Date20261222 extends SimpleMigrationStep {

	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();
		if ($schema->hasTable('cloudink_locks')) {
			return null;
		}
		$table = $schema->createTable('cloudink_locks');
		$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => 64]);
		$table->addColumn('uses', Types::BIGINT, ['notnull' => true, 'default' => 0]);
		$table->setPrimaryKey(['user_id'], 'cloudink_locks_pk');
		return $schema;
	}
}
