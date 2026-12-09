package com.zoopass.verification;

/** Kinds of proof document a customer can upload. */
public enum DocumentType {
    /** Confirmation letter from the organization (e.g. a social-welfare home). */
    CONFIRMATION_LETTER,
    /** List of beneficiaries confirmed by the competent authority. */
    BENEFICIARY_LIST,
    /** Certificate for people with revolutionary merit. */
    MERIT_CERTIFICATE,
    ID_CARD,
    /** 3x4 photo for the monthly pass. */
    PORTRAIT_PHOTO,
    OTHER
}
