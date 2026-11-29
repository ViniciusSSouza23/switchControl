<script setup lang="ts">
import { homePath } from '~/services/access'

await navigateTo(homePath(usePlatform().user), { replace: true })
</script><template><div /></template>
