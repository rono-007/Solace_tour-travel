-- Solace Tours & Travels — Initial RBAC, Site Settings, and Catalogue Seed
-- Idempotent seed script using INSERT OR IGNORE

-- 1. Roles (preserving legacy slugs alongside the 5 canonical roles without silent elevation)
INSERT OR IGNORE INTO roles (id, slug, name, description) VALUES
  ('11111111-1111-4111-8111-111111111100', 'super_admin', 'Super Administrator', 'Business owner with full security, role, user, and platform control.'),
  ('11111111-1111-4111-8111-111111111101', 'admin', 'Administrator', 'Business operations and catalogue management; cannot modify Super Admin privileges.'),
  ('11111111-1111-4111-8111-111111111102', 'editor', 'Content Editor', 'Legacy alias for content_editor permissions.'),
  ('11111111-1111-4111-8111-111111111103', 'enquiry_agent', 'Enquiry Agent', 'Legacy alias for assignment-scoped enquiry_manager permissions.'),
  ('11111111-1111-4111-8111-111111111104', 'content_editor', 'Content Editor', 'Manage permitted tours, destinations, promotions, and media without customer PII or user access.'),
  ('11111111-1111-4111-8111-111111111105', 'enquiry_manager', 'Enquiry Manager', 'Access assigned enquiries, notes, and status updates.'),
  ('11111111-1111-4111-8111-111111111106', 'viewer', 'Viewer', 'Read-only access to approved summary analytics.');

-- 2. Permissions
INSERT OR IGNORE INTO permissions (id, code, description) VALUES
  ('22222222-2222-4222-8222-222222222201', 'tours:read', 'View all tour packages including drafts'),
  ('22222222-2222-4222-8222-222222222202', 'tours:write', 'Create, update, and soft-delete tour packages'),
  ('22222222-2222-4222-8222-222222222203', 'tours:publish', 'Publish and archive tour packages'),
  ('22222222-2222-4222-8222-222222222204', 'destinations:read', 'View destinations and categories'),
  ('22222222-2222-4222-8222-222222222205', 'destinations:write', 'Create, update, and delete destinations and categories'),
  ('22222222-2222-4222-8222-222222222206', 'media:read', 'List and inspect media assets'),
  ('22222222-2222-4222-8222-222222222207', 'media:write', 'Upload and replace media assets'),
  ('22222222-2222-4222-8222-222222222208', 'media:delete', 'Delete unreferenced media assets'),
  ('22222222-2222-4222-8222-222222222209', 'promotions:read', 'View promotional special packages'),
  ('22222222-2222-4222-8222-222222222210', 'promotions:write', 'Create, update, and delete special packages'),
  ('22222222-2222-4222-8222-222222222211', 'enquiries:read', 'View assigned customer enquiries'),
  ('22222222-2222-4222-8222-222222222212', 'enquiries:write', 'Update assigned enquiry status and notes'),
  ('22222222-2222-4222-8222-222222222213', 'users:read', 'View staff users and roles'),
  ('22222222-2222-4222-8222-222222222214', 'users:write', 'Provision and manage non-super-admin staff users'),
  ('22222222-2222-4222-8222-222222222215', 'analytics:read', 'View approved dashboard and analytics summaries'),
  ('22222222-2222-4222-8222-222222222216', 'audit:read', 'View immutable staff activity audit logs'),
  ('22222222-2222-4222-8222-222222222217', 'settings:read', 'View site settings'),
  ('22222222-2222-4222-8222-222222222218', 'settings:write', 'Update site settings'),
  ('22222222-2222-4222-8222-222222222219', 'users:manage_admins', 'Create, edit, or deactivate Super Admin accounts'),
  ('22222222-2222-4222-8222-222222222220', 'roles:read', 'View RBAC roles and permission definitions'),
  ('22222222-2222-4222-8222-222222222221', 'security:write', 'Manage security configuration and revoke staff sessions'),
  ('22222222-2222-4222-8222-222222222222', 'enquiries:read_all', 'View all enquiries regardless of staff assignment'),
  ('22222222-2222-4222-8222-222222222223', 'enquiries:assign', 'Assign enquiries across staff accounts'),
  ('22222222-2222-4222-8222-222222222224', 'enquiries:retry', 'Retry failed email outbox jobs and inspect delivery diagnostics'),
  ('22222222-2222-4222-8222-222222222225', 'enquiries:export', 'Export enquiry records'),
  ('22222222-2222-4222-8222-222222222226', 'tours:restore', 'Restore soft-deleted packages and destinations');

-- 3. Role -> Permission Grants
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT '11111111-1111-4111-8111-111111111100', id FROM permissions;

INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT '11111111-1111-4111-8111-111111111101', id
FROM permissions
WHERE code NOT IN ('users:manage_admins', 'security:write');

INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES
  ('11111111-1111-4111-8111-111111111102', '22222222-2222-4222-8222-222222222201'),
  ('11111111-1111-4111-8111-111111111102', '22222222-2222-4222-8222-222222222202'),
  ('11111111-1111-4111-8111-111111111102', '22222222-2222-4222-8222-222222222203'),
  ('11111111-1111-4111-8111-111111111102', '22222222-2222-4222-8222-222222222204'),
  ('11111111-1111-4111-8111-111111111102', '22222222-2222-4222-8222-222222222205'),
  ('11111111-1111-4111-8111-111111111102', '22222222-2222-4222-8222-222222222206'),
  ('11111111-1111-4111-8111-111111111102', '22222222-2222-4222-8222-222222222207'),
  ('11111111-1111-4111-8111-111111111102', '22222222-2222-4222-8222-222222222209'),
  ('11111111-1111-4111-8111-111111111102', '22222222-2222-4222-8222-222222222210'),
  ('11111111-1111-4111-8111-111111111102', '22222222-2222-4222-8222-222222222215'),
  ('11111111-1111-4111-8111-111111111102', '22222222-2222-4222-8222-222222222226'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222201'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222202'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222203'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222204'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222205'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222206'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222207'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222209'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222210'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222215'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222226'),
  ('11111111-1111-4111-8111-111111111103', '22222222-2222-4222-8222-222222222201'),
  ('11111111-1111-4111-8111-111111111103', '22222222-2222-4222-8222-222222222204'),
  ('11111111-1111-4111-8111-111111111103', '22222222-2222-4222-8222-222222222211'),
  ('11111111-1111-4111-8111-111111111103', '22222222-2222-4222-8222-222222222212'),
  ('11111111-1111-4111-8111-111111111103', '22222222-2222-4222-8222-222222222215'),
  ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222201'),
  ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222204'),
  ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222211'),
  ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222212'),
  ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222215'),
  ('11111111-1111-4111-8111-111111111106', '22222222-2222-4222-8222-222222222215'),
  ('11111111-1111-4111-8111-111111111106', '22222222-2222-4222-8222-222222222204');

-- 4. Tour Categories (preserving existing frontend slugs & labels + family)
INSERT OR IGNORE INTO tour_categories (id, slug, label, caption, icon, sort_order, status) VALUES
  ('33333333-3333-4333-8333-333333333301', 'domestic', 'Domestic Tours', 'Closer to home', 'compass', 1, 'published'),
  ('33333333-3333-4333-8333-333333333302', 'international', 'International Tours', 'Across borders', 'globe', 2, 'published'),
  ('33333333-3333-4333-8333-333333333303', 'honeymoon', 'Honeymoon Packages', 'Time for two', 'heart', 3, 'published'),
  ('33333333-3333-4333-8333-333333333304', 'group', 'Group Tours', 'Better together', 'users', 4, 'published'),
  ('33333333-3333-4333-8333-333333333306', 'family', 'Family Tours', 'Comfortable multi-generation pacing', 'users', 5, 'published');

-- 5. Bundled Media Asset Placeholders (pointing to frontend bundled WebP assets until S3 replacements are uploaded)
INSERT OR IGNORE INTO media_assets (id, object_key, url, alt, mime_type, size_bytes, width, height, focal_x, focal_y, status) VALUES
  ('44444444-4444-4444-8444-444444444401', 'seed/place-0.webp', '/assets/place-0.webp', 'Rice terraces in Bali', 'image/webp', 102400, 1600, 1066, 0.5, 0.5, 'published'),
  ('44444444-4444-4444-8444-444444444402', 'seed/place-1.webp', '/assets/place-1.webp', 'Monastery with Himalayan mountains in Sikkim', 'image/webp', 102400, 1600, 1066, 0.5, 0.5, 'published'),
  ('44444444-4444-4444-8444-444444444403', 'seed/place-2.webp', '/assets/place-2.webp', 'London and the River Thames', 'image/webp', 102400, 1600, 1066, 0.5, 0.5, 'published'),
  ('44444444-4444-4444-8444-444444444404', 'seed/place-3.webp', '/assets/place-3.webp', 'Tropical island and lagoon in the Maldives', 'image/webp', 102400, 1600, 1066, 0.5, 0.5, 'published');

-- 6. Destinations
INSERT OR IGNORE INTO destinations (id, slug, name, country, region, classification, summary, description, cover_image_id, status) VALUES
  ('55555555-5555-4555-8555-555555555501', 'bali', 'Bali', 'Indonesia', 'Southeast Asia', 'international', 'Quiet mornings above the rice terraces.', 'Explore temple courtyards, rice terraces and coastal villages at a relaxed pace.', '44444444-4444-4444-8444-444444444401', 'published'),
  ('55555555-5555-4555-8555-555555555502', 'sikkim', 'Sikkim', 'India', 'Eastern Himalayas', 'domestic', 'Monastery courtyards and high mountain roads.', 'Discover mountain views and monastery towns, with time to adjust to the altitude.', '44444444-4444-4444-8444-444444444402', 'published'),
  ('55555555-5555-4555-8555-555555555503', 'europe', 'Europe', 'Multi-country', 'Western & Central Europe', 'international', 'An afternoon along the Thames.', 'Combine city walks, cultural landmarks and unhurried afternoons across selected European cities.', '44444444-4444-4444-8444-444444444403', 'published'),
  ('55555555-5555-4555-8555-555555555504', 'maldives', 'Maldives', 'Maldives', 'Indian Ocean', 'international', 'Walk from the palms into the lagoon.', 'Make time for lagoon swims, island walks and slow mornings by the sea.', '44444444-4444-4444-8444-444444444404', 'published');

-- 7. Tour Packages
INSERT OR IGNORE INTO tour_packages (
  id, destination_id, slug, title, classification, format, summary, description,
  days, nights, min_travellers, max_travellers, min_departure_travellers,
  traveller_rules_json, itinerary_json, inclusions_json, exclusions_json,
  cover_image_id, theme_key, is_sample, is_featured, status, published_at
) VALUES
  (
    '66666666-6666-4666-8666-666666666601',
    '55555555-5555-4555-8555-555555555501',
    'bali-discovery-5-days',
    'Bali Discovery',
    'international',
    'private',
    'Quiet mornings above the rice terraces.',
    'Explore temple courtyards, rice terraces and coastal villages at a relaxed pace.',
    5, 4, 1, 50, 2,
    '{"adultsMin":1,"childrenAllowed":true,"infantsAllowed":true}',
    '[{"day":1,"title":"Arrive in Bali","description":"Allow time for arrival, transfers and settling in. Confirm transport and check-in arrangements with Solace."},{"day":2,"title":"Ubud and the rice terraces","description":"Spend the day around Ubud, combining a terrace walk with time for local craft shops and a relaxed lunch."},{"day":3,"title":"Temples and village walks","description":"Choose a temple visit and a village walk, allowing time for local customs and travel between stops."},{"day":4,"title":"Time by the coast","description":"Head towards the coast for beach time and a sunset walk."},{"day":5,"title":"Departure","description":"Leave time for check-out and your onward journey. Confirm departure arrangements when planning your trip."}]',
    '["Suggested daily itinerary","Accommodation and transfer preferences to discuss"]',
    '["Prices, reservations and availability require confirmation","Flights, visas, insurance and activity charges require a separate quote"]',
    '44444444-4444-4444-8444-444444444401',
    'terracotta', 1, 1, 'published', unixepoch()
  ),
  (
    '66666666-6666-4666-8666-666666666602',
    '55555555-5555-4555-8555-555555555502',
    'sikkim-mountain-escape-5-days',
    'Sikkim Mountain Escape',
    'domestic',
    'private',
    'Monastery courtyards and high mountain roads.',
    'Discover mountain views and monastery towns, with time to adjust to the altitude.',
    5, 4, 1, 50, 2,
    '{"adultsMin":1,"childrenAllowed":true,"infantsAllowed":true}',
    '[{"day":1,"title":"Arrive in Gangtok","description":"Allow time for arrival, transfers and settling in. Confirm transport and check-in arrangements with Solace."},{"day":2,"title":"Monasteries and local markets","description":"Explore a monastery courtyard and browse Gangtok’s markets at a comfortable pace."},{"day":3,"title":"A mountain day trip","description":"Discuss a suitable mountain excursion with your planner. Access may depend on permits, weather and altitude."},{"day":4,"title":"An unhurried day in town","description":"Leave space for a café stop, local food and places you would like to revisit."},{"day":5,"title":"Departure","description":"Leave time for check-out and your onward journey. Confirm departure arrangements when planning your trip."}]',
    '["Suggested daily itinerary","Accommodation and transfer preferences to discuss"]',
    '["Prices, reservations and availability require confirmation","Flights, visas, insurance and activity charges require a separate quote"]',
    '44444444-4444-4444-8444-444444444402',
    'alpine', 1, 1, 'published', unixepoch()
  ),
  (
    '66666666-6666-4666-8666-666666666603',
    '55555555-5555-4555-8555-555555555503',
    'europe-highlights-7-days',
    'Europe Highlights',
    'international',
    'shared',
    'An afternoon along the Thames.',
    'Combine city walks, cultural landmarks and unhurried afternoons across selected European cities.',
    7, 6, 1, 50, 2,
    '{"adultsMin":1,"childrenAllowed":true,"infantsAllowed":true}',
    '[{"day":1,"title":"Arrive in London","description":"Allow time for arrival, transfers and settling in. Confirm transport and check-in arrangements with Solace."},{"day":2,"title":"Explore London","description":"Combine a Thames-side walk with your preferred museums or neighbourhoods."},{"day":3,"title":"Travel to Paris","description":"Allow time for the journey to Paris, check-in and an evening walk near your accommodation."},{"day":4,"title":"Paris landmarks","description":"Plan visits around the Seine and your chosen landmarks, allowing for entry reservations."},{"day":5,"title":"Neighbourhood walks","description":"Explore local streets, cafés and small shops with time to stop along the way."},{"day":6,"title":"A day at your pace","description":"Keep the day flexible for rest, independent exploring or an optional activity agreed with your planner."},{"day":7,"title":"Departure","description":"Leave time for check-out and your onward journey. Confirm departure arrangements when planning your trip."}]',
    '["Suggested daily itinerary","Accommodation and transfer preferences to discuss"]',
    '["Prices, reservations and availability require confirmation","Flights, visas, insurance and activity charges require a separate quote"]',
    '44444444-4444-4444-8444-444444444403',
    'heritage', 1, 1, 'published', unixepoch()
  ),
  (
    '66666666-6666-4666-8666-666666666604',
    '55555555-5555-4555-8555-555555555503',
    'grand-europe-12-days',
    'Grand Europe',
    'international',
    'shared',
    'An afternoon along the Thames.',
    'Combine city walks, cultural landmarks and unhurried afternoons across selected European cities.',
    12, 11, 1, 50, 2,
    '{"adultsMin":1,"childrenAllowed":true,"infantsAllowed":true}',
    '[{"day":1,"title":"Arrive in London","description":"Allow time for arrival, transfers and settling in. Confirm transport and check-in arrangements with Solace."},{"day":2,"title":"London landmarks","description":"Build a day around Westminster and the South Bank, with breaks between sightseeing stops."},{"day":3,"title":"London at your pace","description":"Choose a museum, a park or a neighbourhood market for a flexible day in the city."},{"day":4,"title":"Travel to Paris","description":"Allow time for the journey to Paris, check-in and an evening walk near your accommodation."},{"day":5,"title":"Explore Paris","description":"Spend the day exploring Paris, choosing a manageable mix of landmarks and neighbourhood walks."},{"day":6,"title":"Museums and gardens","description":"Choose a museum and a garden visit, checking opening days and ticket requirements."},{"day":7,"title":"Travel to Switzerland","description":"Set aside the day for travel and settling into your chosen Swiss base."},{"day":8,"title":"Lakeside walks","description":"Enjoy a lakeside promenade and nearby town, with time for a relaxed lunch."},{"day":9,"title":"Mountain scenery","description":"Discuss a scenic rail or mountain excursion suited to the season and local conditions."},{"day":10,"title":"Travel to Milan","description":"Allow time for the journey to Milan and a short introductory walk after arrival."},{"day":11,"title":"Explore Milan","description":"Plan time around the historic centre, with optional galleries and neighbourhood stops."},{"day":12,"title":"Departure","description":"Leave time for check-out and your onward journey. Confirm departure arrangements when planning your trip."}]',
    '["Suggested daily itinerary","Accommodation and transfer preferences to discuss"]',
    '["Prices, reservations and availability require confirmation","Flights, visas, insurance and activity charges require a separate quote"]',
    '44444444-4444-4444-8444-444444444403',
    'solace', 1, 0, 'published', unixepoch()
  ),
  (
    '66666666-6666-4666-8666-666666666605',
    '55555555-5555-4555-8555-555555555504',
    'maldives-lagoon-4-days',
    'Maldives Lagoon Escape',
    'international',
    'private',
    'Walk from the palms into the lagoon.',
    'Make time for lagoon swims, island walks and slow mornings by the sea.',
    4, 3, 1, 50, 2,
    '{"adultsMin":1,"childrenAllowed":true,"infantsAllowed":true}',
    '[{"day":1,"title":"Arrive on the island","description":"Allow time for arrival, transfers and settling in. Confirm transport and check-in arrangements with Solace."},{"day":2,"title":"Lagoon and beach time","description":"Enjoy the beach and lagoon at your own pace. Ask about locally available water activities."},{"day":3,"title":"A day at your pace","description":"Keep the day flexible for rest, independent exploring or an optional activity agreed with your planner."},{"day":4,"title":"Departure","description":"Leave time for check-out and your onward journey. Confirm departure arrangements when planning your trip."}]',
    '["Suggested daily itinerary","Accommodation and transfer preferences to discuss"]',
    '["Prices, reservations and availability require confirmation","Flights, visas, insurance and activity charges require a separate quote"]',
    '44444444-4444-4444-8444-444444444404',
    'lagoon', 1, 1, 'published', unixepoch()
  );

-- 8. Package <-> Category Links
INSERT OR IGNORE INTO package_categories (package_id, category_id) VALUES
  ('66666666-6666-4666-8666-666666666601', '33333333-3333-4333-8333-333333333302'),
  ('66666666-6666-4666-8666-666666666601', '33333333-3333-4333-8333-333333333303'),
  ('66666666-6666-4666-8666-666666666601', '33333333-3333-4333-8333-333333333304'),
  ('66666666-6666-4666-8666-666666666601', '33333333-3333-4333-8333-333333333306'),
  ('66666666-6666-4666-8666-666666666602', '33333333-3333-4333-8333-333333333301'),
  ('66666666-6666-4666-8666-666666666602', '33333333-3333-4333-8333-333333333304'),
  ('66666666-6666-4666-8666-666666666603', '33333333-3333-4333-8333-333333333302'),
  ('66666666-6666-4666-8666-666666666603', '33333333-3333-4333-8333-333333333304'),
  ('66666666-6666-4666-8666-666666666604', '33333333-3333-4333-8333-333333333302'),
  ('66666666-6666-4666-8666-666666666604', '33333333-3333-4333-8333-333333333304'),
  ('66666666-6666-4666-8666-666666666605', '33333333-3333-4333-8333-333333333302'),
  ('66666666-6666-4666-8666-666666666605', '33333333-3333-4333-8333-333333333303');

-- 9. Default Public Site Settings
INSERT OR IGNORE INTO site_settings (key, value_json, is_public, description) VALUES
  ('agency_name', '"Solace Tours and Travels"', 1, 'Public agency brand name'),
  ('whatsapp_number', '""', 1, 'Agency WhatsApp number in digits-only international format'),
  ('booking_notice', '"Sample itineraries are starting points. Confirm dates, stays and pricing directly with Solace."', 1, 'Public planning disclaimer');
