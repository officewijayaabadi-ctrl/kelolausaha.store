UPDATE business_branches AS branch
SET name = 'Dealer Wijaya Abadi Mulia'
FROM companies AS company
WHERE branch.company_id = company.id
  AND (
    company.slug = 'wijaya-abadi-mulia'
    OR EXISTS (
      SELECT 1
      FROM company_slug_aliases AS alias
      WHERE alias.company_id = company.id
        AND alias.alias_slug = 'wijaya-abadi-mulia'
    )
  )
  AND branch.is_primary = true
  AND branch.name IN ('Cabang Utama', 'Dealer');
