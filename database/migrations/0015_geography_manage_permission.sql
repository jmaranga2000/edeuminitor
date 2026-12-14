INSERT INTO identity.government_permissions (code, description)
VALUES ('geography.manage', 'Import approved national geography reference datasets.')
ON CONFLICT (code) DO NOTHING;

INSERT INTO identity.government_role_permissions (role_id, permission_id)
SELECT role_row.id, permission_row.id
FROM identity.government_roles role_row
JOIN identity.government_permissions permission_row ON permission_row.code = 'geography.manage'
WHERE role_row.code = 'NATIONAL_ADMIN'
ON CONFLICT DO NOTHING;
