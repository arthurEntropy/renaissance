import { SESSION_STATUS } from '../../../../shared/constants/sessionStatus.js'
import { SESSION_EVENTS } from '../../../../shared/constants/sessionEvents.js'
import { STANDARD_DIE_SIZES } from '../../../../shared/constants/dice.js'

export const engagementConfig = {
  namespace: '/engagement',
  sessionType: 'engagement',
  
  createUserData: (data, socketId) => ({
    socketId,
    characterInfo: data.characterInfo,
    selectedDice: data.selectedDice,
    engagementSuccesses: data.engagementSuccesses,
    ready: true
  }),

  additionalSocketHandlers: [

    (socket, { getParticipant, emitSession }) => {
      socket.on(SESSION_EVENTS.RESULT_INDICATOR_UPDATED, ({ sessionId, index, state }) => {
        if (getParticipant(socket, sessionId)) {
          emitSession(sessionId, SESSION_EVENTS.RESULT_INDICATOR_UPDATED, { index, state }, socket.id)
        }
      })
    },
    
    (socket, { getParticipant, emitSession }) => {
      socket.on(SESSION_EVENTS.SUBMIT_ROLL_RESULTS, ({ sessionId, rollResults, characterId }) => {
        const access = getParticipant(socket, sessionId, characterId)
        if (access) {
          const { session, participant: user } = access
          if (!Array.isArray(rollResults?.diceResults) ||
              rollResults.diceResults.length !== user.selectedDice.length || !rollResults.diceResults.every(
            (die, index) => die && Number.isSafeInteger(die.dieRollValue) &&
              STANDARD_DIE_SIZES.includes(die.die?.dieSize) &&
              die.die.dieSize === user.selectedDice[index].dieSize &&
              die.dieRollValue >= 1 && die.dieRollValue <= die.die.dieSize
          )) {
            return socket.emit(SESSION_EVENTS.ERROR, { error: 'Invalid roll results' })
          }

          // Store roll results in session state
          // rollResults.diceResults is an array of DieResult objects from DiceRoller
          user.rollResults = rollResults.diceResults.map((die) => ({
            ...die,
            rolledMaxValue: die.dieRollValue === die.die.dieSize,
          }))
          user.rollTotal = rollResults.diceResults.reduce((sum, die) => sum + die.dieRollValue, 0)

          // Emit session update so both players see the new session state
          emitSession(sessionId, SESSION_EVENTS.SESSION_UPDATED, {
            sessionId, 
            session 
          })
        }
      })
    },
    
    (socket, { getParticipant, emitSession }) => {
      socket.on(SESSION_EVENTS.COMPLETE_SESSION, ({ sessionId }) => {
        const session = getParticipant(socket, sessionId)?.session

        // If session exists and is active, store the winner and mark complete
        if (session && session.status === SESSION_STATUS.ACTIVE && session.users.length === 2 &&
            session.users.every((user) => Number.isFinite(user.rollTotal))) {
          session.winner = session.users[0].rollTotal === session.users[1].rollTotal
            ? -1
            : session.users[0].rollTotal > session.users[1].rollTotal ? 0 : 1
          session.status = SESSION_STATUS.COMPLETED
          emitSession(sessionId, SESSION_EVENTS.SESSION_COMPLETED, {
            session,
            timestamp: new Date()
          })
        }
      })
    },
    
    (socket, { getParticipant, emitSession }) => {
      socket.on(SESSION_EVENTS.SUCCESS_ASSIGNMENT_UPDATED, ({ sessionId, characterId, player, diceIndex, successId }) => {
        if (getParticipant(socket, sessionId, characterId)) {
          emitSession(sessionId, SESSION_EVENTS.SUCCESS_ASSIGNMENT_UPDATED, { characterId, player, diceIndex, successId }, socket.id)
        }
      })
    },
    
    (socket, { getParticipant, emitSession }) => {
      socket.on(SESSION_EVENTS.REROLL_DIE, ({ sessionId, player, diceIndex, newValue, characterId }) => {
        const access = getParticipant(socket, sessionId, characterId)
        if (access) {
          const { session, participant: user } = access
          if (user.rollResults && Number.isInteger(diceIndex) && user.rollResults[diceIndex] &&
              Number.isInteger(newValue) && newValue >= 1 && newValue <= user.rollResults[diceIndex].die.dieSize) {
            
            // Update the DieResult object
            user.rollResults[diceIndex].dieRollValue = newValue
            user.rollResults[diceIndex].originalDieRollValue = newValue
            user.rollResults[diceIndex].rolledMaxValue = newValue === user.rollResults[diceIndex].die.dieSize
            
            // Recalculate total from DieResult objects
            user.rollTotal = user.rollResults.reduce((sum, die) => sum + (die.dieRollValue || 0), 0)
            
            // Emit session update so both players see the new session state
            emitSession(sessionId, SESSION_EVENTS.SESSION_UPDATED, {
              sessionId, 
              session 
            })
            
            // Also emit the die-rerolled event for any UI animations
            emitSession(sessionId, SESSION_EVENTS.DIE_REROLLED, { player, diceIndex, newValue, characterId })
          } else {
            socket.emit(SESSION_EVENTS.ERROR, { error: 'Invalid reroll' })
          }
        }
      })
    },

    // Spectator support: join a session room in read-only mode
    (socket, { activeSessions, isCampaignMember }) => {
      socket.on(SESSION_EVENTS.SPECTATE_SESSION, ({ sessionId }) => {
        const session = activeSessions.get(sessionId)
        if (!session || !session.campaignId || !isCampaignMember(session.campaignId, socket.user.uid)) {
          socket.emit(SESSION_EVENTS.ERROR, { error: 'Engagement session not found or access denied' })
          return
        }
        // Add socket to the session room so it receives future broadcasts
        socket.join(sessionId)
        // Send current session state immediately
        socket.emit(SESSION_EVENTS.SESSION_UPDATED, { session })
        // If session is already completed, also send the final results
        if (session.status === SESSION_STATUS.COMPLETED) {
          socket.emit(SESSION_EVENTS.SESSION_COMPLETED, { session, timestamp: new Date() })
        }
      })
    }
  ]
}
