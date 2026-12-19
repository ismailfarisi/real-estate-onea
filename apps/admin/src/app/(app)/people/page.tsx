import { LIMITS, PHONE_PATTERN, ROLES, ROLE_LABELS } from '@re/shared';
import { ActionForm, Submit } from '@/components/forms';
import { PasswordInput } from '@/components/password-input';
import { Field, PageHead, Status } from '@/components/ui';
import { api } from '@/lib/api';
import { getAgents, getAreas, getTeams } from '@/lib/data';
import { day } from '@/lib/format';
import { can, requirePermission } from '@/lib/session';
import { blockUser, createUser, deleteArea, inviteUser, sendResetLink, signOutUser, unlockUser,  deleteTeam, endLeave, moveAllLeads, saveArea, saveProfile, saveTeam, startLeave, terminateUser, updateUser } from './actions';

interface User { id: string; name: string; email: string; phone: string | null; role: (typeof ROLES)[number]; teamId: string | null; status: string; leaveStartsAt: string | null; leaveEndsAt: string | null; terminatedAt: string | null; brn: string | null; bio: string | null; photoUrl: string | null; languages: string[] | null; publicProfile: boolean; lastLoginAt: string | null; signInBlocked: boolean; mustChangePassword: boolean; lockedUntil: string | null }

export const metadata = { title: 'People & teams' };

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const session = await requirePermission('users.read');
  const manage = can(session, 'users.manage');
  const assign = can(session, 'leads.assign');
  const cms = can(session, 'cms.manage');
  const [users, teams, areas, agents] = await Promise.all([api<User[]>('/users', { query: { status: sp.status } }), getTeams(), getAreas(), getAgents()]);
  const teamName = (id: string | null) => teams.find((t) => t.id === id)?.name ?? '—';
  const others = (id: string) => agents.filter((a) => a.id !== id && a.status === 'active');

  return (
    <>
      <PageHead title="People & teams" intro="Who works here, which team they’re in, and what happens to their leads when they leave or take time off." />
      <form className="filters" method="get">
        <select name="status" defaultValue={sp.status ?? ''} aria-label="Status">
          <option value="">Everyone</option><option value="active">Active</option><option value="on_leave">On leave</option><option value="terminated">Left the company</option>
        </select>
        <button className="btn" type="submit">Filter</button>
      </form>

      <div className="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Role</th><th>Team</th><th>Status</th>{manage || cms ? <th /> : null}</tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.name}<span className="sub">{u.email}{u.brn ? ` · ${u.brn}` : ''}</span></td>
                <td>{ROLE_LABELS[u.role]}</td>
                <td>{teamName(u.teamId)}</td>
                <td>
                  <Status value={u.status} />
                  {u.status === 'on_leave' || u.leaveStartsAt ? <span className="sub">{day(u.leaveStartsAt)} to {day(u.leaveEndsAt)}</span> : null}
                  {u.terminatedAt ? <span className="sub">since {day(u.terminatedAt)}</span> : null}
                  {u.status !== 'terminated' ? (
                    <>
                      <span className="sub">{u.lastLoginAt ? `Last signed in ${day(u.lastLoginAt)}` : 'Hasn’t signed in yet'}</span>
                      {u.signInBlocked ? <span className="sub" style={{ color: 'var(--danger)' }}>Sign-in blocked</span> : null}
                      {u.lockedUntil && new Date(u.lockedUntil) > new Date() ? <span className="sub" style={{ color: 'var(--danger)' }}>Locked after wrong passwords</span> : null}
                      {u.mustChangePassword ? <span className="sub">Will choose a new password at next sign-in</span> : null}
                    </>
                  ) : null}
                  {assign && u.status === 'on_leave' ? (
                    <details className="disclose">
                      <summary>Move their leads</summary>
                      <ActionForm action={moveAllLeads} className="form" confirm={`Move all of ${u.name}’s open leads now?`}>
                        <input type="hidden" name="fromAgentId" value={u.id} />
                        <Field label="All open leads to">
                          <select name="toAgentId" required defaultValue="">
                            <option value="" disabled>Choose an agent</option>
                            {others(u.id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                          </select>
                        </Field>
                        <div><Submit small variant="plain">Move leads</Submit></div>
                      </ActionForm>
                      <span className="sub">To move just one, open the lead and reassign it.</span>
                    </details>
                  ) : null}
                </td>
                {manage || cms ? (
                  <td style={{ minWidth: 280 }}>
                    {manage && u.status !== 'terminated' && u.id !== session.user.id && u.role !== 'owner' ? (
                      <details className="disclose">
                        <summary>Manage</summary>
                        <div className="form">
                          <ActionForm action={updateUser} className="form cols">
                            <input type="hidden" name="id" value={u.id} />
                            <Field label="Name"><input name="name" defaultValue={u.name} required maxLength={LIMITS.personName} /></Field>
                            <Field label="Phone"><input name="phone" inputMode="tel" defaultValue={u.phone ?? ''} pattern={PHONE_PATTERN} title="A phone number with country code, like +971 50 123 4567" maxLength={LIMITS.phone} /></Field>
                            <Field label="Role"><select name="role" defaultValue={u.role}>{ROLES.filter((r) => r !== 'owner').map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select></Field>
                            <Field label="Team"><select name="teamId" defaultValue={u.teamId ?? 'none'}><option value="none">No team</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
                            <Field label="BRN"><input name="brn" defaultValue={u.brn ?? ''} pattern="[A-Za-z0-9\-]{3,40}" title="3 to 40 letters or digits" /></Field>
                            <Field label="New password" hint="Leave empty to keep theirs. Better: email them a reset link under Sign-in below.">
                              <PasswordInput label="New password" name="password" minLength={LIMITS.password.min} maxLength={LIMITS.password.max} pattern="(?=.*[A-Za-z])(?=.*\d).*" autoComplete="new-password" />
                            </Field>
                            <label className="check wide"><input type="checkbox" name="mustChangePassword" defaultChecked /> With a new password, ask them to choose their own when they next sign in</label>
                            <div className="wide"><Submit small variant="plain">Save</Submit></div>
                          </ActionForm>
                          <section className="form" aria-label={`Sign-in for ${u.name}`}>
                            <strong style={{ fontSize: 'var(--text-sm)' }}>Sign-in</strong>
                            <div className="actions">
                              {!u.lastLoginAt && !u.signInBlocked ? (
                                <ActionForm action={inviteUser} className="actions">
                                  <input type="hidden" name="id" value={u.id} />
                                  <Submit small variant="plain">Resend invitation</Submit>
                                </ActionForm>
                              ) : null}
                              {!u.signInBlocked ? (
                                <ActionForm action={sendResetLink} className="actions">
                                  <input type="hidden" name="id" value={u.id} />
                                  <Submit small variant="plain">Email a reset link</Submit>
                                </ActionForm>
                              ) : null}
                              <ActionForm action={signOutUser} className="actions" confirm={`Sign ${u.name} out on every device now?`}>
                                <input type="hidden" name="id" value={u.id} />
                                <Submit small variant="plain">Sign out everywhere</Submit>
                              </ActionForm>
                              {u.lockedUntil && new Date(u.lockedUntil) > new Date() ? (
                                <ActionForm action={unlockUser} className="actions">
                                  <input type="hidden" name="id" value={u.id} />
                                  <Submit small variant="plain">Unlock</Submit>
                                </ActionForm>
                              ) : null}
                              <ActionForm action={blockUser} className="actions" confirm={u.signInBlocked ? undefined : `Stop ${u.name} signing in? Their leads and listings stay with them.`}>
                                <input type="hidden" name="id" value={u.id} />
                                <input type="hidden" name="blocked" value={u.signInBlocked ? '0' : '1'} />
                                <Submit small variant={u.signInBlocked ? 'plain' : 'danger'}>{u.signInBlocked ? 'Let them sign in again' : 'Block sign-in'}</Submit>
                              </ActionForm>
                            </div>
                            <span className="sub">Blocking stops sign-in without moving their work, for a lost phone or a suspension. To let someone go, use End access below.</span>
                          </section>
                          {u.status === 'on_leave' ? (
                            <ActionForm action={endLeave}>
                              <input type="hidden" name="id" value={u.id} />
                              <div><Submit small variant="plain">Back from leave</Submit></div>
                            </ActionForm>
                          ) : (
                            <ActionForm action={startLeave} className="form cols">
                              <input type="hidden" name="id" value={u.id} />
                              <Field label="Leave from"><input type="date" name="startsAt" required /></Field>
                              <Field label="Until"><input type="date" name="endsAt" required /></Field>
                              <Field label="Their open leads" wide>
                                <select name="strategy" defaultValue=""><option value="">Brokerage default</option><option value="keep">Stay with them</option><option value="team_leader">Go to their team leader</option><option value="round_robin">Shared out to the team</option></select>
                              </Field>
                              <Field label="Or give them all to" wide>
                                <select name="coverAgentId" defaultValue=""><option value="">—</option>{others(u.id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
                              </Field>
                              <div className="wide"><Submit small variant="plain">Record leave</Submit></div>
                            </ActionForm>
                          )}
                          <ActionForm action={terminateUser} className="form" confirm={`End ${u.name}’s access now? This signs them out everywhere.`}>
                            <input type="hidden" name="id" value={u.id} />
                            <Field label="Hand their leads and listings to">
                              <select name="reassignToAgentId" defaultValue=""><option value="">Follow the brokerage setting</option>{others(u.id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
                            </Field>
                            <input name="note" placeholder="Note for the record (optional)" maxLength={1000} />
                            <div><Submit small variant="danger">End access</Submit></div>
                          </ActionForm>
                        </div>
                      </details>
                    ) : null}
                    {cms && u.status !== 'terminated' && ['agent', 'team_leader', 'owner', 'admin'].includes(u.role) ? (
                      <details className="disclose">
                        <summary>Website profile</summary>
                        <ActionForm action={saveProfile} className="form">
                          <input type="hidden" name="id" value={u.id} />
                          <label className="check"><input type="checkbox" name="publicProfile" defaultChecked={u.publicProfile} /> Show on the website’s agents page</label>
                          <Field label="Photo link" hint="A web address starting with https://, or an uploaded photo’s path"><input name="photoUrl" defaultValue={u.photoUrl ?? ''} maxLength={500} /></Field>
                          <Field label="Languages" hint="Separate with commas, like English, Arabic, Hindi"><input name="languages" defaultValue={u.languages?.join(', ') ?? ''} /></Field>
                          <Field label="About them"><textarea name="bio" rows={4} maxLength={4000} defaultValue={u.bio ?? ''} /></Field>
                          <div><Submit small variant="plain">Save profile</Submit></div>
                        </ActionForm>
                      </details>
                    ) : null}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {manage ? (
        <section className="section panel">
          <details className="disclose">
            <summary>Add a person</summary>
            <ActionForm action={createUser} className="form cols">
              <Field label="Name"><input name="name" required maxLength={LIMITS.personName} /></Field>
              <Field label="Email"><input name="email" type="email" required maxLength={LIMITS.email} /></Field>
              <Field label="Role"><select name="role" defaultValue="agent">{ROLES.filter((r) => r !== 'owner').map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select></Field>
              <Field label="Team"><select name="teamId" defaultValue=""><option value="">No team</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
              <Field label="Phone"><input name="phone" inputMode="tel" pattern={PHONE_PATTERN} title="A phone number with country code, like +971 50 123 4567" maxLength={LIMITS.phone} /></Field>
              <Field label="BRN" hint="Broker registration number, for agents."><input name="brn" pattern="[A-Za-z0-9\-]{3,40}" title="3 to 40 letters or digits" /></Field>
              <Field label="First password" hint="Leave empty and we’ll email them an invitation to choose their own (best). If you set one, they choose their own at first sign-in."><PasswordInput label="First password" name="password" minLength={LIMITS.password.min} maxLength={LIMITS.password.max} pattern="(?=.*[A-Za-z])(?=.*\d).*" autoComplete="new-password" /></Field>
              <div className="wide"><Submit>Create account</Submit></div>
            </ActionForm>
          </details>
        </section>
      ) : null}

      {can(session, 'teams.manage') ? (
        <div className="split section">
          <section>
            <h2>Teams <small>a team leader sees their team’s leads, listings and numbers</small></h2>
            <div className="panel form">
              {[...teams, { id: '', name: '', leaderId: null, members: 0 }].map((t) => (
                <ActionForm key={t.id || 'new'} action={saveTeam} className="form cols">
                  <input type="hidden" name="id" value={t.id} />
                  <Field label={t.id ? `${t.members} people` : 'New team'}><input name="name" defaultValue={t.name} required maxLength={120} placeholder="Team name" /></Field>
                  <Field label="Leader"><select name="leaderId" defaultValue={t.leaderId ?? ''}><option value="">None</option>{agents.filter((a) => a.role === 'team_leader').map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
                  <div className="wide"><Submit small variant="plain">{t.id ? 'Save' : 'Add team'}</Submit></div>
                </ActionForm>
              ))}
              {teams.length ? (
                <details className="disclose">
                  <summary>Delete a team</summary>
                  {teams.map((t) => (
                    <ActionForm key={t.id} action={deleteTeam} className="actions" confirm={`Delete the ${t.name} team?`}>
                      <input type="hidden" name="id" value={t.id} />
                      <span style={{ minWidth: 140 }}>{t.name}</span>
                      <Submit small variant="danger">Delete</Submit>
                    </ActionForm>
                  ))}
                  <span className="sub">Move its people and areas to another team first.</span>
                </details>
              ) : null}
            </div>
          </section>
          <section>
            <h2>Areas <small>new leads for an area go to the team that covers it. Renaming an area also changes its web address.</small></h2>
            <div className="table-wrap">
              <table>
                <tbody>
                  {areas.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <ActionForm action={saveArea} className="actions">
                          <input type="hidden" name="id" value={a.id} />
                          <input name="name" defaultValue={a.name} required maxLength={160} aria-label="Area name" style={{ width: 160 }} title="Renaming also changes the area’s web address on the website" />
                          <select name="teamId" defaultValue={a.teamId ?? ''} aria-label={`Team for ${a.name}`} style={{ width: 'auto' }}><option value="">No team (shared out)</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                          <Submit small variant="plain">Save</Submit>
                        </ActionForm>
                        <ActionForm action={deleteArea} className="actions" confirm={`Delete ${a.name}? Only areas no listing or lead uses can be deleted.`}>
                          <input type="hidden" name="id" value={a.id} />
                          <Submit small variant="danger">Delete</Submit>
                        </ActionForm>
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td>
                      <ActionForm action={saveArea} className="actions">
                        <input name="name" placeholder="New area" required maxLength={160} style={{ width: 160 }} />
                        <select name="teamId" defaultValue="" aria-label="Team" style={{ width: 'auto' }}><option value="">No team</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                        <Submit small variant="plain">Add</Submit>
                      </ActionForm>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}
