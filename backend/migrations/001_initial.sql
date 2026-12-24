-- Preserve existing MongoDB IDs so links, tokens and imported records remain valid.
CREATE TABLE sales_people (
  "_id" varchar(24) PRIMARY KEY,
  "fullName" varchar(80) NOT NULL,
  "userId" varchar(30) NOT NULL UNIQUE,
  "phone" varchar(20) NOT NULL,
  "passwordHash" text NOT NULL,
  "createdAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL
);

CREATE TABLE customers (
  "_id" varchar(24) PRIMARY KEY,
  "salesPerson" varchar(24) NOT NULL REFERENCES sales_people("_id"),
  "name" varchar(100) NOT NULL,
  "phone" varchar(20) NOT NULL,
  "address" varchar(500) NOT NULL,
  "location" jsonb,
  "visitDate" timestamptz NOT NULL,
  "remarks" varchar(1000) NOT NULL DEFAULT '',
  "deletedAt" timestamptz,
  "createdAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL
);

CREATE TABLE measurement_sheets (
  "_id" varchar(24) PRIMARY KEY,
  "salesPerson" varchar(24) NOT NULL REFERENCES sales_people("_id"),
  "customer" varchar(24) NOT NULL REFERENCES customers("_id"),
  "windows" jsonb NOT NULL CHECK (jsonb_typeof("windows") = 'array' AND jsonb_array_length("windows") > 0),
  "totalAreaSqM" double precision NOT NULL CHECK ("totalAreaSqM" >= 0),
  "totalAreaSqFt" double precision CHECK ("totalAreaSqFt" >= 0),
  "ratePerSqFt" double precision CHECK ("ratePerSqFt" >= 0),
  "pricingVersion" text,
  "totalAmount" double precision CHECK ("totalAmount" >= 0),
  "notes" varchar(1000) NOT NULL DEFAULT '',
  "deletedAt" timestamptz,
  "createdAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL
);

CREATE TABLE leads (
  "_id" varchar(24) PRIMARY KEY,
  "salesPerson" varchar(24) NOT NULL REFERENCES sales_people("_id"),
  "customer" varchar(24) NOT NULL REFERENCES customers("_id"),
  "measurementSheet" varchar(24) NOT NULL UNIQUE REFERENCES measurement_sheets("_id"),
  "tokenAmount" double precision NOT NULL DEFAULT 0 CHECK ("tokenAmount" >= 0),
  "tokenCollectedBy" varchar(24) REFERENCES sales_people("_id"),
  "tokenPaidAt" timestamptz,
  "status" text NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'converted')),
  "deletedAt" timestamptz,
  "createdAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL
);

CREATE TABLE sales_orders (
  "_id" varchar(24) PRIMARY KEY,
  "salesPerson" varchar(24) NOT NULL REFERENCES sales_people("_id"),
  "lead" varchar(24) NOT NULL UNIQUE REFERENCES leads("_id"),
  "customer" varchar(24) NOT NULL REFERENCES customers("_id"),
  "measurementSheet" varchar(24) NOT NULL REFERENCES measurement_sheets("_id"),
  "totalAreaSqFt" double precision NOT NULL CHECK ("totalAreaSqFt" >= 0),
  "ratePerSqFt" double precision NOT NULL CHECK ("ratePerSqFt" >= 0),
  "totalAmount" double precision NOT NULL CHECK ("totalAmount" >= 0),
  "tokenAmount" double precision NOT NULL CHECK ("tokenAmount" >= 0),
  "tokenCollectedBy" varchar(24) REFERENCES sales_people("_id"),
  "tokenPaidAt" timestamptz,
  "balanceAmount" double precision NOT NULL CHECK ("balanceAmount" >= 0),
  "payments" jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof("payments") = 'array'),
  "paymentStatus" text NOT NULL CHECK ("paymentStatus" IN ('unpaid', 'token-paid', 'part-paid', 'paid')),
  "deletedAt" timestamptz,
  "createdAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL
);

CREATE INDEX customers_owner ON customers ("salesPerson", "createdAt" DESC);
CREATE INDEX sheets_owner ON measurement_sheets ("salesPerson", "createdAt" DESC);
CREATE INDEX sheets_customer ON measurement_sheets ("customer");
CREATE INDEX leads_owner ON leads ("salesPerson", "status", "createdAt" DESC);
CREATE INDEX orders_owner ON sales_orders ("salesPerson", "createdAt" DESC);
