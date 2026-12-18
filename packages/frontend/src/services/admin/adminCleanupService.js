import apiClient from '@/services/api/apiClient'

class AdminCleanupService {
  async scan() {
    const response = await apiClient.get('/admin/cleanup/scan', { cache: false })
    return response.data
  }

  async deleteItems(items) {
    const response = await apiClient.post('/admin/cleanup/delete', { items })
    return response.data
  }

  async scanImages() {
    const response = await apiClient.get('/admin/cleanup/images', { cache: false, timeout: 120000 })
    return response.data
  }

  async deleteImages(ids) {
    const response = await apiClient.post('/admin/cleanup/images/delete', { ids }, { timeout: 120000 })
    return response.data
  }
}

export default new AdminCleanupService()
