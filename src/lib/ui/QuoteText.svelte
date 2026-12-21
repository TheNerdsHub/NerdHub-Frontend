<script lang="ts">
  import { formatQuote } from '#lib/quotes'
  let { value }: { value: string } = $props()
</script>
<span style="white-space: pre-line">{formatQuote(value)}</span>
