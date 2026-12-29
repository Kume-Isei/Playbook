-- Only for projects that previously enabled shared editing. Run once as the database owner.
revoke execute on function
  public.invite_editor(uuid,uuid,text),
  public.list_editors(uuid),
  public.open_editor_board(uuid,uuid),
  public.playbook_invite(uuid,uuid),
  public.playbook_claim(uuid,uuid),
  public.load_shared_playbook(uuid,uuid),
  public.save_shared_playbook(uuid,uuid,uuid,jsonb)
from public, anon, authenticated;
