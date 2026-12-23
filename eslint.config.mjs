import antfu from '@antfu/eslint-config'

export default antfu({
  ignores: ['upstream/**', '.cache/**', 'dist/**'],
})
