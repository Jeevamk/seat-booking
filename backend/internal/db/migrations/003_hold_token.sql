-- A secret that is returned only to the browser that created the hold.
-- Confirming or releasing a hold requires it, so nobody can confirm or
-- release someone else's hold just by guessing a booking id.
-- gen_random_uuid() fills it for every new booking automatically.
ALTER TABLE bookings ADD COLUMN hold_token UUID NOT NULL DEFAULT gen_random_uuid();
