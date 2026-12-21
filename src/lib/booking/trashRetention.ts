/** How long a booking stays in the Trash before the nightly cleanup
 *  (api/cron/purge-trash) deletes it for good. Bookings with a payment
 *  record are never auto-deleted. */
export const TRASH_RETENTION_DAYS = 30;
