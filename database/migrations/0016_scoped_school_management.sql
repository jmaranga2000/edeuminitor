INSERT INTO identity.government_role_permissions (role_id, permission_id)
SELECT role_row.id, permission_row.id
FROM identity.government_roles role_row
JOIN identity.government_permissions permission_row ON permission_row.code = 'schools.manage'
WHERE role_row.code IN ('NATIONAL_ADMIN', 'COUNTY_EDUCATION_OFFICER', 'SUB_COUNTY_EDUCATION_OFFICER')
ON CONFLICT DO NOTHING;
