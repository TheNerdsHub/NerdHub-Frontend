<script lang="ts">
  import { goto } from '$app/navigation'

  const uid = $props.id()
  let archiveDialog: HTMLDialogElement
  let declineArchive: HTMLButtonElement
</script>

<button type="button" aria-haspopup="dialog" onclick={() => {
  archiveDialog.showModal()
  declineArchive.focus()
}}>Archived Quotes</button>

<dialog bind:this={archiveDialog}
  aria-labelledby={uid + '-archive-title'} aria-describedby={uid + '-archive-message'}>
  <h2 id={uid + '-archive-title'}>Are You Sure?</h2>
  <p id={uid + '-archive-message'}>These are quotes that have been archived as they relate to former members of the friend group. They are excluded from the quote of the day functionality and are not reachable from the Discord bot</p>
  <div class="actions">
    <button type="button" class="primary" onclick={() => {
      archiveDialog.close()
      void goto('/quotes?archived=true')
    }}>Yes</button>
    <button type="button" bind:this={declineArchive} onclick={() => archiveDialog.close()}>No</button>
  </div>
</dialog>

<style>
  dialog { width: min(29rem, calc(100% - 2rem)); padding: 1.25rem; }
  dialog h2 { margin: 0; }
  dialog .actions { justify-content: end; }
  dialog button { min-width: 5rem; }
</style>
