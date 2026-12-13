-- 0051: Enforce canonical verified-mobile uniqueness on members
-- Never auto-deletes, merges, or overwrites historical member records.
-- Fails loudly with an actionable remediation message if duplicate verified mobiles exist.

DO $$
DECLARE
  dup_groups integer;
BEGIN
  SELECT COUNT(*) INTO dup_groups
  FROM (
    SELECT primary_mobile
    FROM members
    WHERE is_mobile_verified = true
      AND primary_mobile IS NOT NULL
    GROUP BY primary_mobile
    HAVING COUNT(*) > 1
  ) AS dup;

  IF dup_groups > 0 THEN
    RAISE EXCEPTION
      'Cannot create uq_members_verified_mobile: % duplicate verified primary_mobile group(s) exist in members. Preserving all historical records. Complete admin duplicate remediation before retrying migration 0051.',
      dup_groups
      USING ERRCODE = '23505';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_members_verified_mobile
  ON members (primary_mobile)
  WHERE is_mobile_verified = true AND primary_mobile IS NOT NULL;
