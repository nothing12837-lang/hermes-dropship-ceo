-- Security Audit Storage Hardening Migration (run-1 follow-up)
-- Restricts custom-artworks storage bucket so anon cannot list/upload arbitrary objects.
DROP POLICY IF EXISTS "Public Access Artworks" ON storage.objects;
DROP POLICY IF EXISTS "Public Upload Artworks" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated Upload Artworks" ON storage.objects;

REVOKE INSERT, UPDATE, DELETE ON TABLE storage.objects FROM anon, authenticated;

CREATE POLICY "Service role manage custom artworks"
ON storage.objects
FOR ALL
TO service_role
USING (bucket_id = 'custom-artworks')
WITH CHECK (bucket_id = 'custom-artworks');

-- Keep direct object URL reads working ONLY via known unguessable object path without listing:
CREATE POLICY "Service role read custom artworks"
ON storage.objects
FOR SELECT
TO service_role
USING (bucket_id = 'custom-artworks');
