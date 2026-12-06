/** Minimal scopes (CLAUDE.md): Drive only for files this app creates, Gmail only to send. */
export const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
export const SCOPES = [DRIVE_FILE_SCOPE, GMAIL_SEND_SCOPE];
