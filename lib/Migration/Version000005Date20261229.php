<?php

declare(strict_types=1);

namespace OCA\Cloudink\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/** v0.2.0 — which voice notes have arrived, one row each */
class Version000005Date20261229 extends SimpleMigrationStep {

	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();
		if ($schema->hasTable('cloudink_recordings')) {
			return null;
		}
		$table = $schema->createTable('cloudink_recordings');
		$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => 64]);
		$table->addColumn('recording_id', Types::STRING, ['notnull' => true, 'length' => 32]);
		$table->addColumn('claimed_at', Types::BIGINT, ['notnull' => true, 'default' => 0]);
		$table->addColumn('done', Types::SMALLINT, ['notnull' => true, 'default' => 0]);
		// Only while an upload is open: the file it made and what belongs in it
		$table->addColumn('file_id', Types::BIGINT, ['notnull' => false]);
		$table->addColumn('content_hash', Types::STRING, ['notnull' => false, 'length' => 64]);
		$table->setPrimaryKey(['user_id', 'recording_id'], 'cloudink_recordings_pk');
		// Asked on every deletion of a file
		$table->addIndex(['file_id'], 'cloudink_recordings_file');
		return $schema;
	}
}
