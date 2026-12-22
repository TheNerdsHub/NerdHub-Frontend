<script lang="ts">
  import Access from '#lib/ui/Access.svelte'
  import AdminConsole from './AdminConsole.svelte'
</script>
<svelte:head><title>Admin Dashboard · NerdHub</title></svelte:head>
<Access admin><AdminConsole /></Access>
