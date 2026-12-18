import { TABLETOP_EVENTS } from '../../../shared/constants/tabletopSocketEvents.js'
import { getCampaignById, getCampaignMembership } from '../utils/campaignUtils.js'
import { CAMPAIGN_MEMBER_STATUS } from '../../../shared/constants/campaignConstants.js'
import { getAllDataByDirectory, getCharacterRecordById, getDirectory, saveFile } from '../utils/fileService.js'
import { socketAuthMiddleware, socketRequireApproved, validateSocketPayloads, isApprovedSocket } from '../middleware/socketAuth.js'
import { socketRequireCurrentDataGeneration } from '../utils/maintenance.js'
import { ROLL_LOG_CONFLICT } from '../../../shared/constants/rollLog.js'

const TABLETOPS_DIRECTORY = getDirectory('tabletops')
const ROLL_LOG_CAPACITY = 100

/**
 * Loads a tabletop from the file store by ID.
 * Returns null if not found.
 */
function getTabletopById(tabletopId) {
  const all = getAllDataByDirectory(TABLETOPS_DIRECTORY)
  return all.find((t) => t.id === tabletopId && !t.isDeleted) || null
}

function sharedSnapshot(tabletop, includeRollLog = false) {
  const snapshot = { revision: tabletop.revision ?? 0 }
  for (const field of ['items', 'backgroundImage', 'gridSize', 'gridColor', 'gridOpacity', 'mapScale',
    'showPaths', 'radiusAreas', 'combatGroups', 'isInitiativeActive', 'pixelsPerMile',
    'characterTokenSize', 'cultureTokenSize', 'cultureTokensLocked']) {
    if (Object.hasOwn(tabletop, field)) snapshot[field] = tabletop[field]
  }
  if (includeRollLog) {
    snapshot.rollLog = tabletop.rollLog || []
    snapshot.rollLogVersion = tabletop.rollLogVersion ?? 0
  }
  return snapshot
}

/**
 * Sets up the Socket.IO namespace and handlers for the /tabletop room-broadcast layer.
 *
 * Responsibilities:
 *   - Let authenticated campaign members join a per-tabletop room
 *   - Relay STATE_PUSH events to all other room members
 *   - Persist ROLL_LOGGED entries (with 100-entry cap) and relay them to the room
 *
 * Intentionally NOT relayed: measurement activity (handled client-side only).
 */
export function setupTabletopSocketHandlers(io) {
  const ns = io.of('/tabletop')

  // In Socket.IO v4, middlewares registered on the root `io` instance are NOT
  // automatically inherited by named namespaces.  Apply auth here explicitly.
  ns.use(socketAuthMiddleware)
  ns.use(socketRequireApproved)
  ns.use(socketRequireCurrentDataGeneration)

  ns.on('connection', (socket) => {
    validateSocketPayloads(socket, TABLETOP_EVENTS.ERROR, [TABLETOP_EVENTS.LEAVE])
    const userId = socket.user?.uid

    const authorizeTabletop = (tabletopId, campaignId) => {
      try {
        const tabletop = getTabletopById(tabletopId)
        const campaign = tabletop && getCampaignById(tabletop.campaignId)
        const member = campaign && getCampaignMembership(campaign, userId)
        if (!tabletop || !campaign || (campaignId && campaignId !== campaign.id) ||
            !member || member.status !== CAMPAIGN_MEMBER_STATUS.ACCEPTED) {
          socket.emit(TABLETOP_EVENTS.ERROR, { message: 'Tabletop access denied' })
          return null
        }
        return { tabletop, campaign }
      } catch (error) {
        console.error('[tabletopSocket] Failed to verify tabletop access:', error)
        socket.emit(TABLETOP_EVENTS.ERROR, { message: 'Error verifying tabletop access' })
        return null
      }
    }

    const broadcastToMembers = (tabletopId, campaign, event, data) => {
      const roomId = `tabletop:${tabletopId}`
      for (const id of ns.adapter.rooms.get(roomId) || []) {
        const recipient = ns.sockets.get(id)
        if (!recipient) continue
        const member = getCampaignMembership(campaign, recipient.user?.uid)
        if (!isApprovedSocket(recipient) || !member || member.status !== CAMPAIGN_MEMBER_STATUS.ACCEPTED) {
          recipient.leave(roomId)
          recipient.data.tabletopId = null
          recipient.data.campaignId = null
          recipient.emit(TABLETOP_EVENTS.ERROR, { message: 'Tabletop access denied' })
        } else if (id !== socket.id) {
          recipient.emit(event, data)
        }
      }
    }

    socket.on('disconnect', () => {
    })

    // ── Join a tabletop room ──────────────────────────────────────────────────────────────────────────
    socket.on(TABLETOP_EVENTS.JOIN, ({ tabletopId, campaignId }) => {
      if (!tabletopId || !campaignId) {
        return socket.emit(TABLETOP_EVENTS.ERROR, { message: 'tabletopId and campaignId are required' })
      }

      const access = authorizeTabletop(tabletopId, campaignId)
      if (!access) return

      // Leave any previous tabletop rooms to avoid cross-tabletop leakage
      for (const room of socket.rooms) {
        if (room !== socket.id && room.startsWith('tabletop:')) {
          socket.leave(room)
        }
      }

      const roomId = `tabletop:${tabletopId}`
      socket.join(roomId)
      socket.data.tabletopId = tabletopId
      socket.data.campaignId = campaignId

      socket.emit(TABLETOP_EVENTS.JOIN_ACK, { tabletopId, snapshot: sharedSnapshot(access.tabletop, true) })
    })

    // ── Leave a tabletop room ────────────────────────────────────────────────
    socket.on(TABLETOP_EVENTS.LEAVE, () => {
      const tabletopId = socket.data.tabletopId
      if (tabletopId) {
        socket.leave(`tabletop:${tabletopId}`)
        socket.data.tabletopId = null
        socket.data.campaignId = null
      }
    })

    // ── Relay tabletop state to other room members ───────────────────────────
    // The snapshot contains items, background, grid settings, radius areas, etc.
    // It does NOT contain transform (each user has their own viewport) or
    // measurement state (measurement is always local-only).
    socket.on(TABLETOP_EVENTS.STATE_PUSH, ({ tabletopId, snapshot }) => {
      if (!tabletopId || !snapshot) return
      if (socket.data.tabletopId !== tabletopId) return
      const access = authorizeTabletop(tabletopId, socket.data.campaignId)
      if (!access) return
      const authoritative = sharedSnapshot(access.tabletop, Object.hasOwn(snapshot, 'rollLog'))
      broadcastToMembers(tabletopId, access.campaign, TABLETOP_EVENTS.STATE_UPDATED, { tabletopId, snapshot: authoritative })
    })

    // ── Persist and relay a roll log entry ───────────────────────────────────
    // Any campaign member can log a roll; the server persists it and broadcasts it.
    socket.on(TABLETOP_EVENTS.ROLL_LOGGED, ({ tabletopId, campaignId: cid, entry, rollLogVersion }, acknowledge) => {
      const reply = (result) => { if (typeof acknowledge === 'function') acknowledge(result) }
      if (!tabletopId || !entry || typeof entry !== 'object' || Array.isArray(entry)) {
        return reply({ error: 'Invalid roll entry' })
      }
      const access = authorizeTabletop(tabletopId, cid)
      if (!access) return reply({ error: 'Tabletop access denied' })
      if (typeof entry.id !== 'string' || !entry.id) return reply({ error: 'Invalid roll entry ID' })
      if (!Number.isSafeInteger(rollLogVersion) || rollLogVersion < 0 ||
          rollLogVersion !== (access.tabletop.rollLogVersion ?? 0)) {
        return reply({ code: ROLL_LOG_CONFLICT, error: 'Roll history changed; reload the tabletop' })
      }

      // Persist to the tabletop file
      try {
        const { tabletop } = access
        const log = Array.isArray(tabletop.rollLog) ? [...tabletop.rollLog] : []
        const index = entry.id ? log.findIndex((item) => item.id === entry.id) : -1
        if (index >= 0) log[index] = entry
        else log.push(entry)
        if (log.length > ROLL_LOG_CAPACITY) log.shift()
        saveFile({ ...tabletop, rollLog: log }, TABLETOPS_DIRECTORY, tabletop.name, tabletop.id)
      } catch (err) {
        console.error('[tabletopSocket] Failed to persist roll log entry:', err)
        socket.emit(TABLETOP_EVENTS.ERROR, { message: 'Failed to persist roll log entry' })
        return reply({ error: 'Failed to persist roll log entry' })
      }

      broadcastToMembers(tabletopId, access.campaign, TABLETOP_EVENTS.ROLL_RECEIVED, { tabletopId, entry, rollLogVersion })
      reply({ ok: true })
    })

    // ── Relay character stat updates to other room members ───────────────────
    // Emitted by the token info area when a player edits a character's HP or
    // defense directly on the tabletop.  The server relays it without persisting
    // (the sender already saved via REST).
    socket.on(TABLETOP_EVENTS.CHARACTER_UPDATED, ({ tabletopId, character }) => {
      if (!tabletopId || !character) return
      if (socket.data.tabletopId !== tabletopId) return
      const access = authorizeTabletop(tabletopId, socket.data.campaignId)
      if (!access) return
      const saved = getCharacterRecordById(character.id)?.character
      if (!saved) return
      const visible = saved.campaignId === access.campaign.id || saved.characterType === 'beast' ||
        (access.campaign.members || []).some((member) =>
          member.status === CAMPAIGN_MEMBER_STATUS.ACCEPTED && (member.characterIds || []).includes(saved.id))
      if (!visible) return
      broadcastToMembers(tabletopId, access.campaign, TABLETOP_EVENTS.CHARACTER_SYNCED, { tabletopId, character: saved })
    })

    // ── Announce active tabletop change to all campaign members ──────────────
    // Emitted by the GM after successfully updating the active tabletop via REST.
    // The server finds every connected socket in this campaign and notifies them,
    // regardless of which tabletop room they are currently in.
    socket.on(TABLETOP_EVENTS.ANNOUNCE_ACTIVE_TABLETOP, ({ campaignId, activeTabletopId }) => {
      if (!campaignId) return

      // Verify the sender is a GM of this campaign
      const campaign = getCampaignById(campaignId)
      if (!campaign) return
      const member = getCampaignMembership(campaign, userId)
      if (!member || member.role !== 'gm' || member.status !== CAMPAIGN_MEMBER_STATUS.ACCEPTED) return

      // Broadcast to every socket in the namespace that belongs to this campaign
      // (including the sender, so their own store updates consistently)
      for (const [, s] of ns.sockets) {
        const recipient = getCampaignMembership(campaign, s.user?.uid)
        if (s.data.campaignId === campaignId && isApprovedSocket(s) && recipient?.status === CAMPAIGN_MEMBER_STATUS.ACCEPTED) {
          s.emit(TABLETOP_EVENTS.ACTIVE_TABLETOP_CHANGED, { campaignId, activeTabletopId })
        }
      }
    })
  })
}
