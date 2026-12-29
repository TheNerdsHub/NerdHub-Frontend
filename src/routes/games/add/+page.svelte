<script lang="ts">
  import Access from '#lib/ui/Access.svelte'
  import ManualGame from '../../admin/ManualGame.svelte'
</script>

<svelte:head><title>Add Game · NerdHub</title></svelte:head>
<Access>
  <div class="submission">
    <a class="slide-link" href="/games">← Back to Catalog</a>
    <ManualGame />
  </div>
</Access>

<style>
  .submission { max-width: 48rem; margin: 0 auto; }
  .submission > a { display: inline-block; margin-bottom: 1rem; }
</style>
