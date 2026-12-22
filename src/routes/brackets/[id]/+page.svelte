<script lang="ts">
  import { page } from '$app/state'
  import Access from '#lib/ui/Access.svelte'
  import Board from './Board.svelte'
</script>

<Access>
  {#key page.params.id}
    <Board id={page.params.id!} />
  {/key}
</Access>
