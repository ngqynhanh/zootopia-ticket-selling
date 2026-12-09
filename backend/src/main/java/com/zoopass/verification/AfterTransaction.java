package com.zoopass.verification;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Work that must wait for the current transaction to end: audit entries (written in their own transaction,
 * so they must not describe a change that is later rolled back) and file clean-up.
 */
final class AfterTransaction {

    private static final Logger log = LoggerFactory.getLogger(AfterTransaction.class);

    private AfterTransaction() {
    }

    /**
     * Runs {@code work} once the transaction has committed, or right away without a transaction.
     * The change is already saved by then, so a failure is logged instead of failing the request.
     */
    static void onCommit(Runnable work) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            runSafely(work);
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                runSafely(work);
            }
        });
    }

    /** Runs {@code work} if the transaction rolls back, including when the commit itself fails. */
    static void onRollback(Runnable work) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            throw new IllegalStateException("onRollback needs an active transaction");
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                if (status != STATUS_COMMITTED) {
                    runSafely(work);
                }
            }
        });
    }

    private static void runSafely(Runnable work) {
        try {
            work.run();
        } catch (RuntimeException ex) {
            log.error("Follow-up work after the transaction failed", ex);
        }
    }
}
