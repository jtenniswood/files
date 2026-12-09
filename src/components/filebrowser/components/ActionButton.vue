<!--
  * @LastEditors: zhanghengxin ezreal.zhang@icewhale.org
  * @LastEditTime: 2023/4/24 上午11:20
  * @FilePath: /CasaOS-UI/src/components/filebrowser/components/ActionButton.vue
  * @Description:
  *
  * Copyright (c) 2023 by IceWhale, All Rights Reserved.

  -->

<!--
 * @Author: JerryK
 * @Date: 2022-02-23 17:08:21
 * @LastEditors: Jerryk jerry@icewhale.org
 * @LastEditTime: 2022-08-01 18:52:38
 * @Description:
 * @FilePath: /CasaOS-UI/src/components/filebrowser/components/ActionButton.vue
-->
<template>
	<div class="action-btn" @click.stop="$emit('click', $event)">
		<span class="icon" role="button" :aria-label="$t('More')">
			<svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="currentColor">
				<circle cx="4" cy="9" r="1.5" />
				<circle cx="9" cy="9" r="1.5" />
				<circle cx="14" cy="9" r="1.5" />
			</svg>
		</span>
	</div>
</template>

<script>
export default {
	emits: ['click'],
}
</script>
