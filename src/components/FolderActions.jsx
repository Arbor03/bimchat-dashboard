import { useEffect, useRef, useState } from 'react'
import axios from 'axios'
import { API } from '../api'
import Icon from './Icon'

const messages = {
  INVALID_FOLDER_NAME: 'Use a valid folder name without slashes or reserved characters.',
  FOLDER_RETIRED: 'This path belongs to a previous folder. Choose another name.',
  FOLDER_CONFLICT: 'A folder with this name already exists.',
  FOLDER_CHANGED: 'This folder changed while you were editing it. Refresh and try again.',
  FOLDER_NOT_EMPTY: 'This folder still contains files or subfolders. Move its contents before deleting it.',
  FOLDER_PROTECTED: 'This folder is managed by Revit or Drive and cannot be changed here.',
  FOLDER_ACCESS_DENIED: 'You do not have permission to change this folder.',
  FOLDER_SYNC_REQUIRED: 'Drive must finish synchronizing before this folder can be changed.',
  MODEL_MUST_STAY_LOCAL: 'Model folders and their supporting files must stay on the device.',
  DRIVE_UPDATE_REQUIRED: 'Update Drive on this computer before changing its folder settings.',
  DEVICE_ACCESS_DENIED: 'You can manage only computers registered to your account.',
  PREFERENCE_CHANGED: 'These settings changed on another session. Refresh and try again.',
}

export default function FolderActions({ projectId, token, folder, capabilities, members, devices, onChanged }) {
  const [action, setAction] = useState(null)
  const button = useRef(null)
  const can = key => capabilities?.[key] === true
  return <div className="bc-folder-actions">
    <button ref={button} className="bc-button" disabled={!can('create')} onClick={() => setAction('create')} title={can('create') ? 'Create a folder here' : capabilities?.reason || 'Folder creation is not available'}><Icon name="plus" size={17} />New folder</button>
    {folder?.path && <details className="bc-folder-menu"><summary className="bc-button" aria-label={`Actions for ${folder.name}`}><Icon name="more" size={18} />Folder actions</summary><div>
      <button disabled={!can('rename')} onClick={event => { event.currentTarget.closest('details').open = false; setAction('rename') }}><Icon name="rename" size={17} />Rename</button>
      <button disabled={!can('share')} onClick={event => { event.currentTarget.closest('details').open = false; setAction('share') }}><Icon name="share" size={17} />Manage access</button>
      <button disabled={!can('availability')} onClick={event => { event.currentTarget.closest('details').open = false; setAction('availability') }}><Icon name="device" size={17} />Drive availability</button>
      <button className="bc-danger-text" disabled={!can('delete')} onClick={event => { event.currentTarget.closest('details').open = false; setAction('delete') }}><Icon name="trash" size={17} />Delete folder</button>
    </div></details>}
    {folder?.protected && <span className="bc-badge">Managed by Revit / Drive</span>}
    {folder?.syncPolicy === 'always-local' && <span className="bc-badge is-ready"><Icon name="device" size={14} />Always on device</span>}
    {folder?.syncPolicy === 'contains-required' && <span className="bc-badge">Contains required models</span>}
    {action && <FolderDialog key={`${action}:${folder?.path || ''}`} action={action} projectId={projectId} token={token} folder={folder} members={members || []} devices={devices || []} close={() => { setAction(null); button.current?.focus() }} changed={onChanged} />}
  </div>
}

function FolderDialog({ action, projectId, token, folder, members, devices, close, changed }) {
  const dialog = useRef(null)
  const [name, setName] = useState(action === 'rename' ? folder.name : '')
  const [grants, setGrants] = useState(folder?.grants || [])
  const [restricted, setRestricted] = useState(folder?.restricted === true)
  const [deviceModes, setDeviceModes] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  useEffect(() => { const node = dialog.current; node.showModal(); return () => node.close() }, [])
  const titles = { create: 'New folder', rename: 'Rename folder', share: 'Manage folder access', delete: 'Delete folder', availability: 'Drive availability' }
  const submit = async event => {
    event.preventDefault()
    if (inFlight.current) return
    if (['create', 'rename'].includes(action) && !name.trim()) { setError('Enter a folder name.'); return }
    inFlight.current = true; setBusy(true); setError('')
    const base = `${API}/archive/projects/${projectId}/folders`
    const config = { headers: { Authorization: `Bearer ${token}` } }
    try {
      let response
      if (action === 'create') response = await axios.post(base, { parentPath: folder?.path || '', name: name.trim(), version: folder?.version }, config)
      else if (action === 'rename') response = await axios.patch(`${base}/${folder.id}`, { name: name.trim(), version: folder.version }, config)
      else if (action === 'share') response = await axios.put(`${base}/${folder.id}/access`, { grants, restricted, version: folder.version }, config)
      else if (action === 'availability') response = await axios.put(`${base}/${folder.id}/sync-preferences`, { devices: devices.filter(device => Object.hasOwn(deviceModes, device.id)).map(device => ({ deviceId: device.id, mode: deviceModes[device.id], expectedRevision: device.revision })), folderVersion: folder.version }, config)
      else response = await axios.delete(`${base}/${folder.id}`, { ...config, data: { version: folder.version } })
      changed(response.data); close()
    } catch (err) {
      setError(messages[err.response?.data?.code] || (err.response?.status === 403 ? messages.FOLDER_ACCESS_DENIED : err.response?.status === 404 || err.response?.status === 503 ? 'Folder management is not available on the server yet. No changes were confirmed.' : 'The change could not be confirmed. Refresh the folder before trying again.'))
    } finally { inFlight.current = false; setBusy(false) }
  }
  const changeGrant = (email, access) => setGrants(old => [...old.filter(item => item.email !== email), ...(access ? [{ email, access }] : [])])
  return <dialog ref={dialog} className="bc-folder-dialog" aria-labelledby="folder-dialog-title" onCancel={event => { event.preventDefault(); if (!inFlight.current) close() }}>
    <form onSubmit={submit}>
      <div className="bc-toolbar"><h2 id="folder-dialog-title">{titles[action]}</h2><button type="button" className="bc-icon-button" aria-label="Close folder dialog" disabled={busy} onClick={close}><Icon name="close" /></button></div>
      <p className="bc-muted bc-folder-location">{folder?.path || 'Project files'}</p>
      {['create', 'rename'].includes(action) && <label className="bc-folder-field">Folder name<input autoFocus required maxLength={120} value={name} disabled={busy} onChange={event => setName(event.target.value)} placeholder="e.g. Drawings" /></label>}
      {action === 'delete' && <p>Delete <strong>{folder.name}</strong>? Only an empty folder can be deleted. Files and version history will not be deleted by this action.</p>}
      {action === 'availability' && <>
        <p className="bc-muted">Choose separately for each of your computers. Access permissions do not change.</p>
        {folder.syncPolicy === 'always-local' && <p className="bc-folder-note">This folder contains models or supporting files and must stay on every authorized device.</p>}
        {folder.syncPolicy === 'contains-required' && <p className="bc-folder-note">Models inside this folder always stay local. Your choice applies to optional documents only.</p>}
        <div className="bc-folder-grants">{devices.map(device => <label key={device.id}><span><strong>{device.name}</strong><small>{device.status === 'applied' ? 'Settings applied' : device.status === 'conflict' ? 'Needs attention in Drive' : device.status === 'offline' ? 'Offline — applies when Drive reconnects' : 'Pending Drive confirmation'}</small></span><select aria-label={`Storage on ${device.name}`} disabled={busy || folder.syncPolicy === 'always-local' || device.protocol !== 1} value={folder.syncPolicy === 'always-local' ? 'local' : deviceModes[device.id] ?? device.mode ?? 'local'} onChange={event => setDeviceModes(old => ({ ...old, [device.id]: event.target.value }))}><option value="local">Keep on device</option><option value="online-only">Online only</option></select></label>)}</div>
        {!devices.length && <p className="bc-muted">No compatible Drive computers are registered to your account.</p>}
        <p className="bc-muted">Online-only folders stay available on the web. Existing local copies are retained until Drive can safely free the space; unsynced work is never removed automatically.</p>
      </>}
      {action === 'share' && <><p className="bc-muted">Choose access for project members. Project managers retain management access.</p><label className="bc-folder-field"><span><input type="checkbox" checked={restricted} disabled={busy} onChange={event => setRestricted(event.target.checked)} /> Restrict to selected members</span><small>{restricted ? 'Members without an explicit grant have no access at this folder. Existing child-folder grants remain in effect.' : 'Members inherit project or parent-folder access unless overridden below.'}</small></label><div className="bc-folder-grants">{members.filter(member => member.role !== 'BIM Manager').map(member => <label key={member.email}><span><strong>{member.name || member.email}</strong><small>{member.email}</small></span><select disabled={busy} aria-label={`Access for ${member.email}`} value={grants.find(grant => grant.email === member.email)?.access || ''} onChange={event => changeGrant(member.email, event.target.value)}><option value="">{restricted ? 'No access at this folder' : 'Inherited access'}</option><option value="view">View</option><option value="edit">Edit</option></select></label>)}</div>{!members.some(member => member.role !== 'BIM Manager') && <p className="bc-muted">No other project members are available.</p>}</>}
      {error && <p className="bc-error" role="alert">{error}</p>}
      <div className="bc-actions bc-dialog-footer"><button type="button" className="bc-button" onClick={close} disabled={busy}>Cancel</button><button type="submit" className={`bc-button ${action === 'delete' ? 'is-danger' : 'is-primary'}`} disabled={busy || (action === 'availability' && !Object.keys(deviceModes).length)}>{busy ? 'Saving…' : action === 'create' ? 'Create folder' : action === 'delete' ? 'Delete folder' : 'Save changes'}</button></div>
    </form>
  </dialog>
}
