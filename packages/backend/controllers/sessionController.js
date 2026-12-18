import { v4 as uuidv4 } from 'uuid'
import { SESSION_STATUS } from '../../../shared/constants/sessionStatus.js'
import { SESSION_EVENTS } from '../../../shared/constants/sessionEvents.js'
import { engagementConfig } from './sessionConfigs/engagementConfig.js'
import { socketAuthMiddleware, socketRequireApproved, validateSocketPayloads, isApprovedSocket } from '../middleware/socketAuth.js'
import { getCampaignById, getCampaignMembership } from '../utils/campaignUtils.js'
import { getCharacterRecordById } from '../utils/fileService.js'
import { CAMPAIGN_MEMBER_STATUS, CAMPAIGN_ROLE } from '../../../shared/constants/campaignConstants.js'
import { getUserProfile } from './userController.js'
import { USER_ROLE, USER_STATUS } from '../../../shared/constants/userConstants.js'
import { STANDARD_DIE_SIZES } from '../../../shared/constants/dice.js'
import { socketRequireCurrentDataGeneration } from '../utils/maintenance.js'

const SESSION_CLEANUP_INTERVAL = 5 * 60 * 1000 // 5 minutes
const SESSION_MAX_AGE = 30 * 60 * 1000 // 30 minutes

function createSessionController(config) {
  const {
    namespace,
    createUserData,
    additionalSocketHandlers = [],
    sessionType = 'session'
  } = config

  const activeSessions = new Map()
  let sessionIO = null
  const availableSessions = new Map()

  const isCampaignMember = (campaignId, userId) => {
    try {
      const campaign = getCampaignById(campaignId)
      return getCampaignMembership(campaign || {}, userId)?.status === CAMPAIGN_MEMBER_STATUS.ACCEPTED
    } catch (error) {
      console.error('Error verifying engagement campaign membership:', error)
      return false
    }
  }

  const getParticipant = (socket, sessionId, ...characterIds) => {
    const session = activeSessions.get(sessionId)
    const participant = session?.users.find((user) => user.socketId === socket.id)
    if (!participant || (characterIds.length && participant.characterInfo.id !== characterIds[0]) ||
        (session.campaignId && !isCampaignMember(session.campaignId, socket.user.uid))) {
      socket.emit(SESSION_EVENTS.ERROR, { error: 'Session access denied' })
      return null
    }
    session.lastActivityAt = Date.now()
    return { session, participant }
  }

  const emitSession = (sessionId, event, data, excludeSocketId = null) => {
    const session = activeSessions.get(sessionId)
    if (!session) return
    for (const id of sessionIO.adapter.rooms.get(sessionId) || []) {
      const recipient = sessionIO.sockets.get(id)
      if (!recipient) continue
      if (!isApprovedSocket(recipient) ||
          (session.campaignId && !isCampaignMember(session.campaignId, recipient.user.uid))) {
        recipient.leave(sessionId)
        recipient.emit(SESSION_EVENTS.ERROR, { error: 'Session access denied' })
      } else if (id !== excludeSocketId) {
        recipient.emit(event, data)
      }
    }
  }

  const setupSocketHandlers = (io) => {
    sessionIO = io.of(namespace)
    sessionIO.use(socketAuthMiddleware)
    sessionIO.use(socketRequireApproved)
    sessionIO.use(socketRequireCurrentDataGeneration)

    sessionIO.on('connection', (socket) => {
      validateSocketPayloads(socket, SESSION_EVENTS.ERROR)
      setupCommonHandlers(socket)
      
      additionalSocketHandlers.forEach(handler => {
        handler(socket, { activeSessions, sessionIO, sessionType, getParticipant, emitSession, isCampaignMember })
      })
    })
    
    setInterval(() => {
      const now = new Date()
      for (const [sessionId, session] of activeSessions.entries()) {
        const sessionAge = now - session.lastActivityAt
        if (sessionAge > SESSION_MAX_AGE) {
          // Notify all connected clients before cleanup
          emitSession(sessionId, SESSION_EVENTS.SESSION_EXPIRED, {
            message: `${sessionType.charAt(0).toUpperCase() + sessionType.slice(1)} expired due to inactivity`,
            sessionId
          })
          activeSessions.delete(sessionId)
          if (availableSessions.get(session.campaignId) === sessionId) {
            availableSessions.delete(session.campaignId)
          }
        }
      }
    }, SESSION_CLEANUP_INTERVAL).unref()
  }

  // We only send a cancellation message if both users haven't accepted results.
  // If both users have accepted, the session is completed successfully, so we don't notify.     
  const sendCancellationMessage = (sessionId, session, characterName) => {
    const bothUsersAccepted = session.users.length === 2 && 
                             session.users.every(user => user.accepted === true)
    
    if (!bothUsersAccepted) {
      emitSession(sessionId, SESSION_EVENTS.SESSION_CANCELLED, {
        message: `Opponent has left the ${sessionType}`,
        characterName: characterName
      })
    }
  }

  // Handlers used by all session types
  const setupCommonHandlers = (socket) => {

    socket.on(SESSION_EVENTS.AUTO_JOIN_OR_CREATE, async (data) => {
      try {
        const profile = await getUserProfile(socket.user.uid)
        if (!socket.connected) return
        if (socket.data.engagementSessionId && activeSessions.has(socket.data.engagementSessionId)) {
          return socket.emit(SESSION_EVENTS.ERROR, { error: 'Already in an engagement session' })
        }
        if (!profile || profile.status !== USER_STATUS.APPROVED) {
          return socket.emit(SESSION_EVENTS.ERROR, { error: 'Account access denied' })
        }
        const campaignId = data.campaignId || null
        const campaign = campaignId && getCampaignById(campaignId)
        const member = campaign && getCampaignMembership(campaign, socket.user.uid)
        if (campaignId && member?.status !== CAMPAIGN_MEMBER_STATUS.ACCEPTED) {
          return socket.emit(SESSION_EVENTS.ERROR, { error: 'Campaign access denied' })
        }
        const character = getCharacterRecordById(data.characterInfo?.id)?.character
        const canControlCharacter = character && !character.isDeleted &&
          (!character.campaignId || character.campaignId === campaignId) &&
          (profile.role === USER_ROLE.ADMIN || character.ownerId === socket.user.uid ||
            (character.campaignId === campaignId && campaignId && member?.role === CAMPAIGN_ROLE.GM))
        if (!canControlCharacter || !Array.isArray(data.selectedDice) ||
            !data.selectedDice.every((die) => STANDARD_DIE_SIZES.includes(die?.dieSize)) ||
            !Array.isArray(data.engagementSuccesses)) {
          return socket.emit(SESSION_EVENTS.ERROR, { error: 'Invalid or unauthorized character' })
        }
        const userData = createUserData({
          ...data,
          characterInfo: { ...data.characterInfo, name: character.name, ownerId: character.ownerId, campaignId: character.campaignId },
        }, socket.id)
        const availableSessionId = availableSessions.get(campaignId)
        if (availableSessionId && activeSessions.has(availableSessionId)) {
          const session = activeSessions.get(availableSessionId)
          if (session.users.length === 1 && session.status === SESSION_STATUS.WAITING) {
            session.users.push(userData)
            session.status = SESSION_STATUS.ACTIVE
            session.lastActivityAt = Date.now()
            socket.join(availableSessionId)
            socket.data.engagementSessionId = availableSessionId

            emitSession(availableSessionId, SESSION_EVENTS.SESSION_UPDATED, {
              sessionId: availableSessionId,
              session
            })
            availableSessions.delete(campaignId)
            return
          }
        }

        const sessionId = uuidv4()
        const newSession = {
          id: sessionId,
          createdAt: new Date(),
          lastActivityAt: Date.now(),
          users: [userData],
          campaignId,
          status: SESSION_STATUS.WAITING
        }
        activeSessions.set(sessionId, newSession)
        availableSessions.set(campaignId, sessionId)
        socket.join(sessionId)
        socket.data.engagementSessionId = sessionId
        socket.emit(SESSION_EVENTS.SESSION_CREATED, { sessionId, session: newSession })
      } catch (error) {
        console.error('Error joining engagement session:', error)
        socket.emit(SESSION_EVENTS.ERROR, { error: 'Failed to join engagement session' })
      }
    })

    socket.on(SESSION_EVENTS.DISCONNECT, () => {
      for (const [sessionId, session] of activeSessions.entries()) {
        const userIndex = session.users.findIndex(user => user.socketId === socket.id)
        
        if (userIndex !== -1) {
          const leavingUser = session.users[userIndex]
          const characterName = leavingUser.characterInfo?.name
          
          session.users.splice(userIndex, 1)
          
          if (availableSessions.get(session.campaignId) === sessionId && session.users.length === 0) {
            availableSessions.delete(session.campaignId)
          }
          
          // If no users remain, delete the session entirely
          // (spectators may still be in the Socket.IO room — notify them first)
          // Otherwise, notify remaining user of cancellation
          if (session.users.length === 0) {
            emitSession(sessionId, SESSION_EVENTS.SESSION_CANCELLED, {
              message: `${sessionType.charAt(0).toUpperCase() + sessionType.slice(1)} ended`,
              characterName,
            })
            activeSessions.delete(sessionId)
          } else {
            sendCancellationMessage(sessionId, session, characterName)
          }
          break
        }
      }
    })

    socket.on(SESSION_EVENTS.CANCEL_SESSION, ({ sessionId }) => {
      const access = getParticipant(socket, sessionId)
      if (access) {
        const { session, participant } = access
        const characterName = participant.characterInfo?.name
        
        // Notify users of cancellation if needed
        sendCancellationMessage(sessionId, session, characterName)
        
        activeSessions.delete(sessionId)
        if (availableSessions.get(session.campaignId) === sessionId) {
          availableSessions.delete(session.campaignId)
        }
      }
    })

    socket.on(SESSION_EVENTS.ACCEPTANCE_STATE_UPDATED, ({ sessionId, characterId, accepted }) => {
      const access = getParticipant(socket, sessionId, characterId)
      if (!access || typeof accepted !== 'boolean') return
      access.participant.accepted = accepted
      emitSession(sessionId, SESSION_EVENTS.ACCEPTANCE_STATE_UPDATED, { characterId, accepted }, socket.id)
    })
  }

  return {
    setupSocketHandlers,
    getActiveSessions: () => activeSessions,
    getSessionIO: () => sessionIO
  }
}

export const setupEngagementHandlers = createSessionController(engagementConfig).setupSocketHandlers
