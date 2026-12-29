<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

/** What a request that brings a voice note is to do */
enum ClaimState {
	/** Store it now */
	case Claimed;
	/** Nothing, it has arrived before */
	case Stored;
	/** Nothing, another request is at it: the browser keeps its copy */
	case Busy;
}
