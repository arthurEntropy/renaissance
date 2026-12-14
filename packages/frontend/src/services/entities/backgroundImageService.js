import BaseEntityService from './baseEntityService'

class BackgroundImageService extends BaseEntityService {
  constructor() {
    super('/backgroundImages', 'background image')
  }

  getDefaultEntity() {
    return { id: null, isDeleted: false, imageUrl: '', index: 0 }
  }
}

export default new BackgroundImageService()
