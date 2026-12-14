import BaseEntityService from './baseEntityService'
import { createDefaultSkillCheckSuccess } from '@shared/types'

class SkillCheckSuccessService extends BaseEntityService {
  constructor() {
    super('/skillCheckSuccesses', 'skill check success')
  }
  getDefaultEntity() {
    return createDefaultSkillCheckSuccess()
  }
}
export default new SkillCheckSuccessService()
