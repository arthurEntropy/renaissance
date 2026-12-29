import apiClient from '@/services/api/apiClient'

class CardPrintSettingsService {
  async get() {
    const response = await apiClient.get('/card-print-settings')
    return response.data
  }

  async update(settings) {
    const response = await apiClient.put('/card-print-settings', settings)
    return response.data
  }
}

export default new CardPrintSettingsService()
