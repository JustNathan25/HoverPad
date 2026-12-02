-- HoverPad Pre-Launch Security Lockdown & Self-Serve Account Deletion
-- Run once in Supabase Dashboard -> SQL Editor:
-- https://supabase.com/dashboard/project/sdijafgznorbgusivxbj/sql/new

-- 1. Drop legacy permissive anon policies & overly broad SELECT policy
DROP POLICY IF EXISTS "anon_notes_all" ON public.notes;
DROP POLICY IF EXISTS "anon_projects_all" ON public.projects;
DROP POLICY IF EXISTS "anon_profiles_all" ON public.profiles;
DROP POLICY IF EXISTS "anon_project_members_all" ON public.project_members;
DROP POLICY IF EXISTS "Project owners can remove members" ON public.project_members;

-- 1b. Allow project owner direct SELECT visibility during INSERT ... RETURNING *
ALTER POLICY "projects_select_member"
  ON public.projects
  USING (
    owner_id = (SELECT auth.uid())
    OR (SELECT private.has_project_access(projects.id))
  );

-- 2. Replace permissive note_revisions policy with authenticated project-member policies
DROP POLICY IF EXISTS "note_revisions_all_access" ON public.note_revisions;
ALTER TABLE public.note_revisions ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS note_revisions_project_id_idx
  ON public.note_revisions (project_id);

CREATE POLICY "note_revisions_select_member"
  ON public.note_revisions FOR SELECT
  TO authenticated
  USING ((SELECT private.has_project_access(note_revisions.project_id)));

CREATE POLICY "note_revisions_insert_member"
  ON public.note_revisions FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.has_project_access(note_revisions.project_id)));

CREATE POLICY "note_revisions_delete_member"
  ON public.note_revisions FOR DELETE
  TO authenticated
  USING ((SELECT private.has_project_access(note_revisions.project_id)));

-- 3. Self-serve Delete Own Account RPC (strictly deletes only auth.uid())
CREATE OR REPLACE FUNCTION public.delete_own_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  DELETE FROM public.profiles WHERE id = v_uid;
  DELETE FROM auth.users WHERE id = v_uid;
END;
$function$;

REVOKE ALL ON FUNCTION public.delete_own_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_own_account() TO authenticated;
