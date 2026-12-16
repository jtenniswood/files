<!--
  * @LastEditors: zhanghengxin ezreal.zhang@icewhale.org
  * @LastEditTime: 2023/4/24 上午11:20
  * @FilePath: /CasaOS-UI/src/components/filebrowser/components/FileBreadcrumb.vue
  * @Description:
  *
  * Copyright (c) 2023 by IceWhale, All Rights Reserved.

  -->

<!--
 * @Author: JerryK
 * @Date: 2022-03-01 15:40:34
 * @LastEditors: Jerryk jerry@icewhale.org
 * @LastEditTime: 2022-05-26 23:13:48
 * @Description:
 * @FilePath: \CasaOS-UI\src\components\filebrowser\components\FileBreadcrumb.vue
-->
<template>
	<div>
		<b-breadcrumb size="is-medium">
			<b-breadcrumb-item v-for="(item, index) in pathCollection" v-show="item.show || item == activeHide"
				:key="item + index"
				:active="checkActive(index)" @click="open(item)">
				<template v-if="item == activeHide">
					<b-dropdown ref="breadDrop" :triggers="['']" animation="fade1" append-to-body aria-role="list"
						class="file-dropdown">
						<template #trigger>
							<p role="button">
								<b-icon id="das" custom-size="mdi-18px" icon="dots-horizontal">
								</b-icon>
							</p>
						</template>
						<b-dropdown-item v-for="(sitem, index) in hideItems" :key="`ff${index}`" aria-role="menuitem"
							@click="subOpen(sitem)">
							{{ sitem.name }}
						</b-dropdown-item>

					</b-dropdown>
				</template>
				<template v-else>
					{{ item.name }}
				</template>
			</b-breadcrumb-item>
		</b-breadcrumb>
		<b-breadcrumb id="shadowBread" class="shadow" size="is-medium">
			<b-breadcrumb-item v-for="(item, index) in pathCollection" :key="`fake${item}${index}`">
				{{ item.name }}
			</b-breadcrumb-item>
		</b-breadcrumb>
	</div>
</template>

<script>
import findLast from 'lodash/findLast'
import map from 'lodash/map'
import remove from 'lodash/remove'
import slice from 'lodash/slice'
import sum from 'lodash/sum'
import { mountDisplayName } from '../sidebar/mountName.js'

export default {
	inject: ['filePanel'],
	data() {
		return {
			pathCollection: [],
			hideItems: [],
			activeHide: {},
		}
	},
	computed: {
		breadcrumbItems() {
			return this.buildPathArray(this.$store.state.currentPath)
		},
		dropMenu() {
			return this.$refs.breadDrop[0]
		},
	},
	watch: {
		breadcrumbItems(items) {
			this.pathCollection = items
			this.onResize()
		},
	},
	created() {
		this.pathCollection = this.breadcrumbItems
	},
	mounted() {

	},
	methods: {
		open(item) {
			if (item == this.activeHide) {
				this.$refs.breadDrop[0].isActive = !this.$refs.breadDrop[0].isActive
				return false
			}
			this.filePanel.getFileList(item.path)
		},
		subOpen(item) {
			this.filePanel.getFileList(item.path)
			// this.onResize(this.pathArray)
		},
		checkActive(index) {
			return index == this.pathCollection.length - 1
		},
		onResize() {
			const shadowBread = document.getElementById('shadowBread')
			const containerWidth = document.getElementById('bread-container').clientWidth
			this.$nextTick(() => {
				this.hideItems = []
				const shadowBreadWidth = shadowBread.clientWidth
				if (shadowBreadWidth > containerWidth) {
					const shadowBreadList = shadowBread.getElementsByTagName('li')
					const shadowBreadListWidth = map(shadowBreadList, (item) => {
						return item.clientWidth
					})
					this.pathCollection.forEach((item, index) => {
						if (index > 0 && sum(shadowBreadListWidth) + 50 > containerWidth && index < this.pathCollection.length - 1) {
							remove(shadowBreadListWidth, (item, index) => {
								return index == 1
							})
							item.show = false
							this.hideItems.push(item)
						}
					})
					this.activeHide = findLast(this.pathCollection, (item) => {
						return !item.show
					})
				}
			})
		},

		buildPathArray(path) {
			if (path == '/') {
				path = path.substr(1)
			}
			const arr = path.split('/')
			const collection = arr.map((item, index) => {
				const itemPath = item === ''
					? '/'
					: slice(arr, 0, index + 1).join('/')
				const isMount = this.$standaloneFiles && this.filePanel.standaloneMountPoints.includes(itemPath)
				const smbDrive = isMount
					? this.filePanel.smbDrives?.find(drive => drive.path === itemPath)
					: undefined
				return {
					name: isMount
						? mountDisplayName(itemPath, this.$store.state.sidebarNames, smbDrive)
						: item || 'Root',
					show: true,
					path: itemPath,
				}
			})
			return this.$standaloneFiles
				? collection.slice(1)
				: collection
		},
	},
}
</script>

<style>
</style>
