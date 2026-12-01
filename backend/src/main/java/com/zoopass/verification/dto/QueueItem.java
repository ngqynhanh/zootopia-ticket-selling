package com.zoopass.verification.dto;

/**
 * One row of the staff review queue: the document plus the organization it belongs to.
 *
 * @param document         the uploaded document
 * @param organizationName organization of the group booking, for the staff screen
 */
public record QueueItem(VerificationResponse document, String organizationName) {
}
