import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/authStore'
import { watch } from 'vue'
import AuthService from '@/services/auth/authService'
import TitlePage from '@/pages/TitlePage.vue'
const CharactersPage = () => import('@/pages/CharactersPage.vue')
const BestiaryPage = () => import('@/pages/BestiaryPage.vue')
const AncestriesPage = () => import('@/pages/AncestriesPage.vue')
const CulturesPage = () => import('@/pages/CulturesPage.vue')
const MestieriPage = () => import('@/pages/MestieriPage.vue')
const AbilitiesPage = () => import('@/pages/AbilitiesPage.vue')
const WorldElementsPage = () => import('@/pages/WorldElementsPage.vue')
const EquipmentPage = () => import('@/pages/EquipmentPage.vue')
const RulesPage = () => import('@/pages/RulesPage.vue')
const AdminPage = () => import('@/pages/AdminPage.vue')
const ArtPage = () => import('@/pages/ArtPage.vue')
const VirtualTabletopPage = () => import('@/pages/VirtualTabletopPage.vue')
const CampaignWorldMapPage = () => import('@/pages/CampaignWorldMapPage.vue')
const DesignLabPage = () => import('@/pages/DesignLabPage.vue')
const ModalLabPage = () => import('@/pages/ModalLabPage.vue')
const CampaignLobbyPage = () => import('@/pages/CampaignLobbyPage.vue')

const routes = [
  { path: '/', component: TitlePage },
  { path: '/rules/:id?', name: 'Rules', component: RulesPage },
  { path: '/ancestries/:id?', component: AncestriesPage },
  { path: '/cultures/:id?', component: CulturesPage },
  { path: '/mestieri/:id?', component: MestieriPage },
  { path: '/world-elements/:id?', component: WorldElementsPage },
  { 
    path: '/characters/:id?', 
    component: CharactersPage
  },
  { 
    path: '/bestiary/:id?', 
    component: BestiaryPage
  },
  { 
    path: '/abilities', 
    component: AbilitiesPage, 
    meta: { overlay: true } 
  },
  { 
    path: '/equipment', 
    component: EquipmentPage, 
    meta: { overlay: true } 
  },
  { 
    path: '/art', 
    component: ArtPage,
    meta: { requiresAuth: true, requiresAdmin: true }
  },
  { 
    path: '/admin', 
    component: AdminPage,
    meta: { requiresAuth: true, requiresAdmin: true }
  },
  {
    path: '/design-lab',
    component: DesignLabPage,
    meta: { requiresAuth: true, requiresAdmin: true },
  },
  {
    path: '/modal-lab',
    component: ModalLabPage,
    meta: { requiresAuth: true, requiresAdmin: true },
  },
  {
    path: '/campaigns/:slug/tabletop/:tabletopId',
    component: VirtualTabletopPage,
    meta: { requiresAuth: true },
  },
  {
    path: '/campaigns/:slug/world-map',
    component: CampaignWorldMapPage,
    meta: { requiresAuth: true },
  },
  {
    path: '/campaigns/:slug',
    component: CampaignLobbyPage,
    meta: { requiresAuth: true },
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

// Global navigation guard
router.beforeEach(async (to, from, next) => {
  const authStore = useAuthStore()
  
  // Wait for auth to be ready
  await AuthService.waitForAuth()
  
  // If authenticated and loading, wait for user profile reactively
  if (authStore.isAuthenticated && authStore.isLoading) {
    // Wait for loading to complete using a Promise with reactive watcher
    await new Promise((resolve) => {
      const stopWatch = watch(
        () => authStore.isLoading,
        (isLoading) => {
          if (!isLoading) {
            stopWatch() // Clean up watcher
            resolve()
          }
        },
        { immediate: true }
      )
    })
  }
  
  // Check if route requires authentication
  if (to.meta.requiresAuth) {
    if (!authStore.isAuthenticated) {
      // Redirect to home page if not authenticated
      next('/')
      return
    }
    
    // Check if route requires admin privileges
    if (to.meta.requiresAdmin) {
      if (!authStore.isAdmin) {
        // Redirect to home if not admin
        next('/')
        return
      }
    }
    
    // Check if route requires user approval
    if (to.meta.requiresApproval) {
      if (authStore.isPending) {
        // Redirect to home if pending approval
        next('/')
        return
      }
    }
  }
  
  next()
})

export default router
