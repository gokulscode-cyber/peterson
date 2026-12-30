ALTER TABLE measurement_sheets
  ADD COLUMN "image2" text,
  ADD COLUMN "hasImage2" boolean NOT NULL DEFAULT false;
