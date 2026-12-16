-- Draft-only AI business workspace. No operations, messaging or payment triggers.
CREATE TABLE public.ai_business_work_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  module text NOT NULL CHECK (module IN ('customers','content','market','software','knowledge','workflow','revenue','workforce')),
  evidence text NOT NULL CHECK (length(btrim(evidence)) BETWEEN 1 AND 16000),
  prompt text NOT NULL CHECK (length(btrim(prompt)) BETWEEN 1 AND 24000),
  draft text NOT NULL CHECK (length(btrim(draft)) BETWEEN 1 AND 32000),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','rejected')),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid,
  reviewed_at timestamptz,
  CHECK ((status = 'draft' AND reviewed_by IS NULL AND reviewed_at IS NULL)
      OR (status IN ('approved','rejected') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
);

CREATE INDEX ai_business_work_items_created_at_idx ON public.ai_business_work_items (created_at DESC);
ALTER TABLE public.ai_business_work_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_business_work_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ai_business_work_items TO authenticated;
GRANT INSERT (module, evidence, prompt, draft) ON public.ai_business_work_items TO authenticated;
GRANT UPDATE (status) ON public.ai_business_work_items TO authenticated;

CREATE POLICY "Super admins read business drafts" ON public.ai_business_work_items
  FOR SELECT TO authenticated USING (public.is_super_admin());
CREATE POLICY "Super admins create business drafts" ON public.ai_business_work_items
  FOR INSERT TO authenticated WITH CHECK (public.is_super_admin() AND created_by = auth.uid() AND status = 'draft');
CREATE POLICY "Super admins review pending drafts" ON public.ai_business_work_items
  FOR UPDATE TO authenticated
  USING (public.is_super_admin() AND status = 'draft')
  WITH CHECK (public.is_super_admin() AND status IN ('approved','rejected') AND reviewed_by = auth.uid());

CREATE FUNCTION public.stamp_ai_business_review() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.status <> 'draft' OR NEW.status NOT IN ('approved','rejected') THEN
    RAISE EXCEPTION 'Only pending drafts may be reviewed once';
  END IF;
  NEW.reviewed_by := auth.uid();
  NEW.reviewed_at := now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER ai_business_review_stamp
  BEFORE UPDATE ON public.ai_business_work_items
  FOR EACH ROW EXECUTE FUNCTION public.stamp_ai_business_review();
