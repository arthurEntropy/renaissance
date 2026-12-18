import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import AuthService from '@/services/auth/authService'
import router from '@/router/router'
import { useUserStore } from './userStore'
import { useCampaignStore } from './campaignStore'
import { useCharactersStore } from './charactersStore'
import { USER_STATUS, USER_ROLE } from '@shared/constants/userConstants'
import { cancelAllRequests } from '@/services/api/apiClient'

export const useAuthStore = defineStore('auth', () => {
  // State
  const user = ref(null)
  const isLoading = ref(true)
  const error = ref(null)
  const notInvited = ref(false)

  // Getters - derive from user profile in userStore
  const isAuthenticated = computed(() => user.value !== null)
  
  // Role and status checks use the userStore's profile
  const isAdmin = computed(() => {
    const userStore = useUserStore()
    return userStore.userProfile?.role === USER_ROLE.ADMIN
  })

  const isPending = computed(() => {
    const userStore = useUserStore()
    return userStore.userProfile?.status === USER_STATUS.PENDING
  })

  const isApproved = computed(() => {
    const userStore = useUserStore()
    return userStore.userProfile?.status === USER_STATUS.APPROVED
  })

  // Tracks the UID currently being synced to prevent duplicate concurrent syncs.
  // The auth listener and explicit signIn/signOut calls can both trigger syncAuthScopedData;
  // this guard ensures only one sync runs at a time per user/null state.
  let syncingUid = undefined
  let syncGeneration = 0

  const syncAuthScopedData = async (firebaseUser) => {
    const uid = firebaseUser?.uid ?? null
    if (syncingUid === uid) return

    try {
      syncingUid = uid
      const generation = ++syncGeneration
      const previousUid = user.value?.uid ?? null
      user.value = firebaseUser

      const userStore = useUserStore()
      const campaignStore = useCampaignStore()

      if (uid !== previousUid) {
        cancelAllRequests()
        userStore.reset()
        campaignStore.reset()
        useCharactersStore().reset()
      }
      if (!firebaseUser) {
        return
      }

      await userStore.fetch()
      if (generation === syncGeneration) await campaignStore.fetch()
    } finally {
      if (syncingUid === uid) syncingUid = undefined
    }
  }

  // Actions
  const signInWithGoogle = async () => {
    try {
      error.value = null
      notInvited.value = false
      isLoading.value = true
      
      const result = await AuthService.signInWithGoogle()
            await syncAuthScopedData(result.user)
      
      return result
    } catch (err) {
      error.value = err.message
      
      // If not invited, sign out the user and set flag
      if (err.message.includes('not invited')) {
        notInvited.value = true
        await AuthService.signOut()
        await syncAuthScopedData(null)
      }
      
      throw err
    } finally {
      isLoading.value = false
    }
  }

  const clearNotInvited = () => {
    notInvited.value = false
    error.value = null
  }

  const signOut = async () => {
    try {
      error.value = null
      await AuthService.signOut()
      await syncAuthScopedData(null)
      
      // Redirect to title page
      router.push('/')
    } catch (err) {
      error.value = err.message
      throw err
    }
  }

  const checkAuthStatus = async () => {
    try {
      isLoading.value = true
      const currentUser = await AuthService.waitForAuth()
      await syncAuthScopedData(currentUser)
    } catch (err) {
      error.value = err.message
    } finally {
      isLoading.value = false
    }
  }

  const initializeAuthListener = () => {
    AuthService.onAuthStateChange(async (firebaseUser) => {
      try {
        await syncAuthScopedData(firebaseUser)
      } catch (err) {
        console.error('Error in auth state listener:', err)
        error.value = err.message
      } finally {
        isLoading.value = false
      }
    })
  }

  return {
    // State
    user,
    isLoading,
    error,
    notInvited,
    
    // Getters
    isAuthenticated,
    isAdmin,
    isPending,
    isApproved,
    
    // Actions
    signInWithGoogle,
    signOut,
    checkAuthStatus,
    initializeAuth: initializeAuthListener,
    clearNotInvited
  }
})