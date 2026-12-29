ALTER TABLE sales_people
  ALTER COLUMN "userId" TYPE varchar(254),
  ALTER COLUMN "phone" DROP NOT NULL,
  ALTER COLUMN "passwordHash" DROP NOT NULL,
  ADD COLUMN "passwordPlain" text,
  ADD COLUMN "previousUserId" text,
  ADD COLUMN "deletedAt" timestamptz,
  ADD COLUMN "lastLoginAt" timestamptz,
  ADD COLUMN "lastLogoutAt" timestamptz,
  ADD COLUMN "active" boolean NOT NULL DEFAULT true,
  ADD COLUMN "sessionVersion" integer NOT NULL DEFAULT 0,
  ADD COLUMN "permissions" jsonb NOT NULL DEFAULT '{"customers":true,"leads":true,"orders":true,"measurements":true}',
  ADD COLUMN "role" text NOT NULL DEFAULT 'sales' CHECK ("role" IN ('sales', 'admin')),
  ADD COLUMN "protectedAdmin" boolean NOT NULL DEFAULT false;

ALTER TABLE measurement_sheets
  ADD COLUMN "image" text,
  ADD COLUMN "hasImage" boolean NOT NULL DEFAULT false;

CREATE TABLE mesh_prices (
  "_id" text PRIMARY KEY,
  "price" double precision NOT NULL CHECK ("price" > 0)
);

CREATE TABLE range_catalogs (
  "_id" text PRIMARY KEY,
  "ranges" jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof("ranges") = 'array'),
  "__v" integer NOT NULL DEFAULT 0
);
