-- 2026-11-11: record which programme page a CSR enquiry was sent from.
--
-- The ICE website now carries the CSR enquiry form on each programme page
-- (/roots, /zoo, /skilling). Each form sends a fixed, read-only programme
-- ("Roots", "Zoo" or "Skilling"); the general form on /csr sends none, so the
-- column stays NULL for those enquiries and for every existing row.
--
-- Idempotent so it can be re-applied safely on prod.

ALTER TABLE `csr_enquiries`
    ADD COLUMN IF NOT EXISTS `programme` VARCHAR(50) NULL AFTER `area_of_interest`;

-- Show the programme in the enquiry emails, just before the area of interest,
-- on every template whose detail table already lists the area.
UPDATE `csr_email_templates`
   SET `detail_fields` = REPLACE(`detail_fields`, 'areaOfInterest', 'programme,areaOfInterest')
 WHERE `detail_fields` LIKE '%areaOfInterest%'
   AND `detail_fields` NOT LIKE '%programme%';
