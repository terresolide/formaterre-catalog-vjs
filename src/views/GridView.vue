<script setup>
  import { computed, defineAsyncComponent, reactive, watch, onMounted } from 'vue';
  import { useRoute, useRouter } from "vue-router"
  import { useElasticsearch } from '@/stores/elasticsearch';
  import { useSelection } from '@/stores/selection'
  import { useConfig } from '@/stores/config'
  import { useClient } from '@/stores/client'
  import { useUser } from '@/stores/user'
  import { useCatalog} from '@/stores/catalog'
  import { useLoaderState} from '@/stores/loaderState.js'
  import MetadataList from '@/components/MetadataList.vue'
  import FormGrid from '@/components/FormGrid.vue'
  import PageNavigation from '@/components/PageNavigation.vue'
  import MetadataPage from '@/components/MetadataPage.vue'
  const getMetaConverter = () => import('@/modules/metadataConverter.js') 
  const getStacRequester = () => import('@/modules/stacRequester.js')
  const CommandLine = defineAsyncComponent(() => import('@/components/CommandLine.vue'))
  const selection = useSelection()
  const elasticsearch = useElasticsearch()
  let data = reactive({
    initialize: false,
    list: [],
    bbox: null,
    pagination: {
      count: 0,
      total: 0
    },
    converter: null,
    osRequester: null,
    reset: false,
    oldroute: {name: null, params: {}, query: {}},
    parent: null,
    aggregations: [],
    metadata: null,
    hasChild: true,
    stacRequester: null,
    lastGrid: null
  })
  const route = useRoute()
  const router = useRouter()
  const config = useConfig()
  const user = useUser()
  const client = useClient()
  const catalogs = useCatalog()
  const loader = useLoaderState()
  const access = computed(() => {
        if (!data.metadata) {
            // voir le sso pour le catalogue....
            
            // sinon
            client.setCurrent(null)
            return {view: 1, download: 1}
        }
        if (data.metadata.stac) {
            var stac = data.metadata.links.api.STAC
            var stacAccess = stac.access
            if (!stacAccess) {
                return {view:true, download:true}
            }
            if (!user.email) {
                // getRecords(route)
                return {view: stacAccess.view === "free" ? 1 : -1, download: stacAccess.download === "free" ? 1: -1}
            }
            var acc = {view: user.hasRole(stacAccess.view), download: user.hasRole(stacAccess.download)}
            var url = new URL(stac.url)
            var cl = client.getSSO(url.hostname)
            
            var found = /(?:charter)([0-9]+)/.exec(stacAccess.view)
            var charterId = null
            if (found && found.length >  1) {
              charterId = parseInt(found[1])
            }
            found = /(?:charter)([0-9]+)/.exec(stacAccess.download)
            if (found && found.length >  1) {
              charterId = parseInt(found[1])
            }
            var roles = stacAccess.download.split(',')
            var charterObj = {}
            if (charterId) {
              if (roles.length === 1) {
                 acc.download = client.charters.signed.indexOf(charterId) >= 0
                 acc.view = acc.download
              }
              var charterObj = {
                charter: {
                  id: charterId,
                  signed: client.charters.signed.indexOf(charterId) >= 0,
                  only: roles.length === 1 // uniquement le "rôle" charter
                }
              }
            }

            if ( !cl ) {
                return Object.assign(acc,charterObj)
            }
            data.metadata.ssoId = cl.sso.getId()
            client.setCurrent(cl)
            // fusionne les droits d'accès et l'authentification
            if (cl.sso.getEmail()) {
                getRecords(route)
                return Object.assign(acc, charterObj)
            } else {
                getRecords(route)
                return Object.assign({view: acc.view > 0 ? 0 : -1, download: acc.download > 0 ? 0 : -1 },charterObj)
            } 
            
        }
        // cas Opensearch
        // sinon voir où indiquer la contrainte d'accès dans les métadonnées... dans constraints ce serait loguique!
        return {view: 1, download:1}
  })
  const tokenClientCurrent = computed(() => {
        var token = null
        if (client.current) {
            token = client.current.sso.getToken()
        }
        return token
  })
  function mergeAggregations (aggregations) {
    if (Object.keys(data.aggregations).length === 0 || data.reset) {
      data.aggregations = aggregations
      data.reset = false
      return aggregations
    }
    for (var key in aggregations) {
      if (data.aggregations[key]) {
        data.aggregations[key] = aggregations[key]
      } 
    }
    return data.aggregations

  }

  watch(() => route,
   (newroute) => {
      console.log('--- WATCH ROUTE DANS GRID VIEW ---')
      if (data.oldroute) {
        if (data.oldroute.name !== newroute.name || (newroute.params.catalog && newroute.params.catalog !== data.oldroute.params.catalog)) {
          console.log('--- RESET ---')
          data.reset = true

        }
      }
      data.initialize = true
     
      elasticsearch.setCatalog(newroute.name, newroute.params.catalog, newroute.params.id)
      if (newroute.params.id) {
          if (!data.oldroute.params.id) {
              data.lastGrid = data.oldroute
              data.parent = null
               console.log('EST-CE QU\'ON RECHARGE LES METADONNÉES')
              getMetadata(newroute.params.id)
          } else if (data.oldroute.params.id !== newroute.params.id) {
              data.parent = data.oldroute
               console.log('EST-CE QU\'ON RECHARGE LES METADONNÉES')
              getMetadata(newroute.params.id)
          } else {
            // on fait que getRecords
            getRecords(newroute.query)
          }
         
          
      } else {
          data.metadata = null
          data.bbox = null
          data.parent = null
          data.lastGrid = null
          getRecords(newroute.query)
      }
      data.oldroute = Object.assign({},newroute)
  }, {immediate: true, deep: true})
  onMounted(() => {
    console.log('--- ON MOUNTED  DANS GRID VIEW ---')
    if (data.initialize) {
        return
    }
    // elasticsearch.setCatalog(route.name, route.params.catalog)
    // getRecords(route.query)
    
  })
  function convert (uuid, metadata, query) {
      loader.changeStateTrue()
      if (!data.converter) {
          getMetaConverter()
          .then(converter => {
              data.converter = converter.default()
              
              transform(uuid, metadata)
              .then(grp => {
                console.log('getRecords dans getMetaConverter')
                getRecords(route.query)
              }) 
              loader.changeStateFalse()
              
              
          })
      } else {
           transform(uuid, metadata)
           .then(grp => {
              console.log('getRecords sans get')
              getRecords(route.query)
            })
           
           loader.changeStateFalse()
      }
      // calcule l'accès pour les enfants??? ou dans computed???
  }
  function transform (uuid, metadata) {
    return new Promise ((successClb, rejectClb) => {
      var meta = data.converter.transform(uuid, metadata)
      data.bbox = meta.geojson
      if (!meta.parentIdentifier) {
          data.parent = null
      }
      if (!meta.group) {
          elasticsearch.getGroup(meta.uuid)
          .then(grpId => {
              var group = catalogs.getGroupById(grpId)
              meta.group = group ? group.name : null
              data.metadata = meta
              if (successClb) {
                successClb(group)
              }
          }, err => {
            data.metadata = meta
            if (rejectClb) {
                rejectClb(err)
            }
        })
          
      } else {
          data.metadata = meta
          if (successClb) {
            successClb(meta.group)
          }
      }
    })
      // getRecords(route.query)
  }
  function launchStac () {
     
      if (!data.stacRequester) {
          getStacRequester()
          .then(x => { 
               data.stacRequester = x.stacRequester()
               getStacRecords()
          })
      } else {
          getStacRecords()
      }
  }
  function getStacRecords () {
      
      var stac = data.metadata.links.api.STAC
      // stac.query = Object.assign(stac.query, {'product:type': ['INTERFEROGRAM', 'TIMESERIE', 'AUXILIARYDATA']})
      // stac.query = Object.assign(stac.query, {'grid:code': ['BALKANS']})
      var requester = data.stacRequester
      requester.set(stac.url, stac.query, config.state.size, data.metadata.cds)
      loader.changeStateTrue()
      requester.getRecords(data.metadata, route, tokenClientCurrent.value)
      .then(json => { 
            if (json.list) {
              data.list = json.list
              data.pagination = Object.assign(data.pagination, json.pagination)
              data.bbox = null
            }
            data.aggregations = json.aggregations
            loader.changeStateFalse()
      }, err => {loader.changeStateFalse()})
  }
  function getMetadata(uuid) {
      if (!uuid) {
          data.metadata = null
          return
      }
      loader.changeStateTrue()
      elasticsearch.getMetadata(uuid)
      .then(meta => { 
          data.list = []
          meta.group = catalogs.getCurrentGrp()
          data.hasChild = true
          
          convert(uuid, meta)
          
         
      }, err => {loader.changeStateFalse()})
  }
  function close () {
    if (data.parent) {
        router.push(data.parent)
    } else if (data.lastGrid && data.lastGrid.name) {
        router.push(data.lastGrid)
    } else {
        router.push({name:'grid'})
    }
  }
  function getRecords (query) {
    if (data.metadata && data.metadata.stac && data.stacRequester) {
        launchStac()
        return
    }
    loader.changeStateTrue()
    elasticsearch.getRecords(query)
    .then(json => {
        if (json.list) {
          data.list = json.list
          console.log(json.list)
          data.pagination = Object.assign(data.pagination, json.pagination)
          if (data.metadata && data.list.length === 0) {
              data.bbox = data.metadata.geojson
              if (Object.keys(query).length === 0) {
                data.hasChild = false
              }
          } else {
              data.bbox = null
          }
        }
        
        loader.changeStateFalse()
        if (json.list.length === 0 && data.metadata ) {
           if (data.metadata.stac) {
            data.hasChild = true
            launchStac()
           } 

            return {}
        } else {
            return elasticsearch.treatmentAggregations(json.aggregations)
        }
    }, err => {
        loader.changeStateFalse()
    }).then(values => {
        mergeAggregations(values)
    })
  }
  function loginSelection() {
      
    client.getSsoFromId(selection.sso).sso.login()
    selection.setSSO(null)
    
  }
</script>

<template>
  <template v-if="selection.sso && !client.getSsoFromId(selection.sso).sso.getEmail()">
    <div   class="warning" >
        <div @click="selection.setSSO(null)" class="fmt-close" >
            <font-awesome-icon icon="fa-solid fa-remove" />
        </div>
        <div> {{$t('connect_to_sso', {sso: client.getSsoFromId(selection.sso).name})}}</div>
        <div style="text-align:right;"><button @click="loginSelection">{{$t('login')}}</button></div>
    </div>
  </template>
  <main>
    <FormGrid :aggregations="data.aggregations" :list="data.list" :bbox="data.bbox"></FormGrid>
    <template v-if="selection.download">
        <command-line :download="selection.download"></command-line>
    </template>
    <template v-if="route.params.id">
       <metadata-page :metadata="data.metadata" :has-child="data.hasChild" :access="access" @close="close">
            <div>
              <div style="text-align:center;margin:15px 0;">
                <PageNavigation :tot="data.pagination" :from="data.pagination.from" :inside="true"></PageNavigation>
              </div>
              <MetadataList :list="data.list" :access="access" :ssoId="data.metadata.ssoId" :inside="true"></MetadataList>
            </div>
       </metadata-page>
    </template>
    <template v-else>
        <div class="grid-content">
          <div style="text-align:center;margin:15px 0;">
            <PageNavigation :tot="data.pagination"></PageNavigation>
          </div>
          <MetadataList :list="data.list" :access="access"></MetadataList>
        </div>
    </template>
  </main>
</template>
<style>

</style>
<style scoped>
div.grid-content {
  max-width: calc(100% - 330px);
  margin-left:330px;
}
div.warning {
    position:fixed;
    padding: 20px;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    text-align:left;
    font-size: 1.5em;
    border: 1px solid darkred;
    background: white;
    box-shadow: 2px 2px 2px 1px rgba(0, 0, 0, 0.5);
    z-index:100;
}
div.warning div.fmt-close {
   font-size: 1rem;
   position:absolute;
   right: 1px;
   top: 1px;
   padding:0 1px;
   line-height:1;
}
div.warning div.fmt-close:hover {
    border-color: darkred;
}
</style>
